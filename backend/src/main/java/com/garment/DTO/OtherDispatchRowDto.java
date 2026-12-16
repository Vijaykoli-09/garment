package com.garment.DTO;

import java.math.BigDecimal;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.Data;

@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class OtherDispatchRowDto {
    private Long id;
    private String materialGroupName;
    private String materialName;
    private String fabricationSerialNo;
    private String fabricationName;
    private String shade;
    private BigDecimal kho;
    private String unit;
    private Integer qty;
    private BigDecimal rate;
    private BigDecimal amt;
}
