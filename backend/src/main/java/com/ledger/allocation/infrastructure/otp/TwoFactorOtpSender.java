package com.ledger.allocation.infrastructure.otp;

import com.ledger.allocation.domain.enums.OtpChannel;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
@Primary
@ConditionalOnProperty(name = "otp.provider", havingValue = "twofactor")
public class TwoFactorOtpSender implements OtpSender {

    private static final Logger log = LoggerFactory.getLogger(TwoFactorOtpSender.class);

    private final RestClient restClient;
    private final String apiKey;
    private final String template;

    public TwoFactorOtpSender(
            @Value("${twofactor.base-url:https://2factor.in/API/V1}") String baseUrl,
            @Value("${twofactor.api-key:}") String apiKey,
            @Value("${twofactor.otp-template:}") String template
    ) {
        this.restClient = RestClient.builder().baseUrl(baseUrl).build();
        this.apiKey = apiKey;
        this.template = template;
    }

    @Override
    public void send(OtpChannel channel, String destination, String code) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalStateException("TWOFACTOR_API_KEY is not configured.");
        }

        String normalizedPhone = normalizeIndianPhone(destination);
        boolean hasTemplate = template != null && !template.isBlank();
        String path = hasTemplate
                ? "/{apiKey}/SMS/{phone}/{otp}/{template}"
                : "/{apiKey}/SMS/{phone}/{otp}";

        try {
            String response = restClient.get()
                    .uri(uriBuilder -> hasTemplate
                            ? uriBuilder.path(path).build(apiKey, normalizedPhone, code, template)
                            : uriBuilder.path(path).build(apiKey, normalizedPhone, code))
                    .retrieve()
                    .body(String.class);

            log.info("2Factor OTP sent via {} to {} | response={}", channel, maskPhone(normalizedPhone), response);
        } catch (Exception e) {
            log.error("2Factor OTP failed for {}", maskPhone(normalizedPhone), e);
            throw new IllegalStateException("Failed to send OTP SMS. Please try again later.", e);
        }
    }

    private String normalizeIndianPhone(String phone) {
        String digits = phone.replaceAll("\\D", "");
        if (digits.length() == 10) return "+91" + digits;
        if (digits.length() == 12 && digits.startsWith("91")) return "+" + digits;
        return phone.startsWith("+") ? phone : "+" + digits;
    }

    private String maskPhone(String phone) {
        return phone.length() > 4 ? "***" + phone.substring(phone.length() - 4) : "***";
    }
}