package com.garment.controller;

import com.garment.entity.ChallanPayment;
import com.garment.model.PaymentRecipt;
import com.razorpay.RazorpayClient;
import com.razorpay.RazorpayException;
import org.json.JSONObject;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.transaction.annotation.Transactional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.time.ZoneId;
import com.garment.repository.*;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.security.Principal;
import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/challan-payments")
public class ChallanPaymentController {

    public record OrderRequest(Long challanId, BigDecimal amount) {}
    public record VerifyRequest(String orderId, String paymentId, String signature) {}

    @Value("${razorpay.key.id}")
    private String keyId;
    @Value("${razorpay.key.secret}")
    private String keySecret;

    private final ChallanPaymentRepository payments;
    private final DispatchChallanRepository challans;
    private final CustomerRegistrationRepository customers;
    private final PartyRepository parties;
    private final PaymentReciptRepository receipts;

    public ChallanPaymentController(ChallanPaymentRepository payments, DispatchChallanRepository challans,
                                    CustomerRegistrationRepository customers, PartyRepository parties,
                                    PaymentReciptRepository receipts) {
        this.receipts = receipts;
        this.payments = payments;
        this.challans = challans;
        this.customers = customers;
        this.parties = parties;
    }

    // Party name always comes from the logged-in user, never from the request.
    private String partyOf(Principal principal) {
        var customer = customers.findByPhone(principal.getName()).orElseThrow();
        return parties.findById(customer.getPartyId()).orElseThrow().getPartyName();
    }

    @GetMapping("/mine")
    public List<ChallanPayment> mine(Principal principal) {
        return payments.findByPartyNameIgnoreCase(partyOf(principal));
    }

    @PostMapping("/order")
    public ResponseEntity<?> createOrder(@RequestBody OrderRequest req, Principal principal) {
        String party = partyOf(principal);
        var challan = challans.findById(req.challanId()).orElse(null);
        if (challan == null || !party.trim().equalsIgnoreCase(String.valueOf(challan.getPartyName()).trim())) {
            return error("Challan not found.");
        }
        BigDecimal paid = payments.findByChallanIdAndStatus(challan.getId(), "CONFIRMED").stream()
                .map(p -> p.amount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (req.amount() == null || req.amount().compareTo(BigDecimal.ONE) < 0
                || req.amount().compareTo(challan.getNetAmt().subtract(paid)) > 0) {
            return error("Enter a valid amount.");
        }
        try {
            long paise = req.amount().movePointRight(2).setScale(0, RoundingMode.HALF_UP).longValueExact();
            JSONObject options = new JSONObject();
            options.put("amount", paise);
            options.put("currency", "INR");
            options.put("receipt", "ch_" + challan.getId() + "_" + System.currentTimeMillis());
            options.put("payment_capture", 1);
            com.razorpay.Order order = new RazorpayClient(keyId, keySecret).orders.create(options);

            ChallanPayment p = new ChallanPayment();
            p.challanId = challan.getId();
            p.challanNo = challan.getChallanNo();
            p.partyName = party;
            p.amount = req.amount();
            p.method = "RAZORPAY";
            p.status = "CREATED";
            p.razorpayOrderId = order.get("id");
            p.createdAt = LocalDateTime.now();
            payments.save(p);
            return ResponseEntity.ok(Map.of("keyId", keyId, "orderId", p.razorpayOrderId, "amount", paise));
        } catch (RazorpayException e) {
            return error("Could not start payment. Please try again.");
        }
    }

    @PostMapping("/verify")
    @Transactional
    public ResponseEntity<?> verify(@RequestBody VerifyRequest req, Principal principal) {
        String party = partyOf(principal);
        ChallanPayment p = payments.findByRazorpayOrderId(req.orderId()).orElse(null);
        if (p == null || !p.partyName.equalsIgnoreCase(party)) {
            return error("Payment not found.");
        }
        if (!validSignature(req.orderId() + "|" + req.paymentId(), req.signature())) {
            return error("Payment verification failed.");
        }
        if ("CONFIRMED".equals(p.status)) {
            return ResponseEntity.ok(Map.of("status", p.status));
        }
        PaymentRecipt receipt = new PaymentRecipt();
        receipt.setPaymentTo("Party");
        receipt.setPartyName(p.partyName);
        receipt.setPaymentDate(LocalDate.now(ZoneId.of("Asia/Kolkata")));
        receipt.setPaymentThrough("Razorpay");
        receipt.setAmount(p.amount);
        receipt.setDiscountAmount(BigDecimal.ZERO);
        receipt.setRemarks("Challan " + p.challanNo + " / " + req.paymentId());
        receipts.save(receipt);

        p.status = "CONFIRMED";
        p.reference = req.paymentId();
        p.razorpayPaymentId = req.paymentId();
        payments.save(p);
        return ResponseEntity.ok(Map.of("status", p.status));
    }

    private boolean validSignature(String payload, String signature) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(keySecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String expected = HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
            return signature != null && MessageDigest.isEqual(expected.getBytes(), signature.getBytes());
        } catch (GeneralSecurityException e) {
            return false;
        }
    }

    private ResponseEntity<?> error(String message) {
        return ResponseEntity.badRequest().body(Map.of("error", message));
    }
}