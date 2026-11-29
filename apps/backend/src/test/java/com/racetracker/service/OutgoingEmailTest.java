package com.racetracker.service;

import com.racetracker.config.RaceTrackerProperties;
import com.racetracker.support.TestMessages;
import jakarta.mail.Session;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.thymeleaf.context.Context;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;

class OutgoingEmailTest {

    private static final String LINK = "https://tracker.example.com/verify-email?token=abc123";

    @Test
    void plainTextKeepsTheReadableContentAndDropsMarkup() {
        String text = OutgoingEmail.plainText(render("email-verification", "verificationLink", LINK));

        assertThat(text)
            .startsWith("Race Tracker")
            .contains("Hello Ada,")
            .contains("Welcome to Race Tracker! Please verify your account by selecting the button below.")
            .contains("Verify account")
            .contains("Thank you,\nThe Race Tracker Team")
            .doesNotContain("<", "font-family", "\n\n\n");
        assertThat(text.split(java.util.regex.Pattern.quote(LINK), -1)).hasSize(2);
    }

    @Test
    void plainTextSpellsOutLinksThatAreOnlyBehindText() {
        String html = render("account-deletion-scheduled", "signInUrl", "https://tracker.example.com/login");

        assertThat(OutgoingEmail.plainText(html)).contains("Open the sign-in page <https://tracker.example.com/login>");
    }

    @Test
    void composedMessageCarriesTheSenderNameAndBothBodies() throws Exception {
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        OutgoingEmail.compose(message, settings("Race Tracker Platform"), "runner@example.com", "Verify",
            render("email-verification", "verificationLink", LINK));
        message.saveChanges();

        InternetAddress from = (InternetAddress) message.getFrom()[0];
        assertThat(from.getAddress()).isEqualTo("noreply@example.com");
        assertThat(from.getPersonal()).isEqualTo("Race Tracker Platform");
        assertThat(raw(message))
            .contains("multipart/alternative")
            .contains("text/plain; charset=UTF-8")
            .containsPattern("text/html; ?charset=UTF-8");
    }

    @Test
    void composedMessageStillAcceptsInlineImages() throws Exception {
        MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
        MimeMessageHelper helper = OutgoingEmail.compose(message, settings(null), "runner@example.com", "Approved",
            "<p>Approved</p><img src=\"cid:checkInQr\" alt=\"QR\"/>");
        helper.addInline("checkInQr", new ByteArrayResource(new byte[] {1, 2, 3}), "image/png");
        message.saveChanges();

        assertThat(raw(message)).contains("multipart/related", "multipart/alternative", "Content-ID: <checkInQr>");
    }

    @Test
    void senderFallsBackToTheBareAddressWithoutAName() {
        assertThat(OutgoingEmail.sender(settings(" ")).getPersonal()).isNull();
        assertThat(OutgoingEmail.sender(settings(null)).getAddress()).isEqualTo("noreply@example.com");
    }

    @Test
    void senderHeaderValueRoundTripsForPlainTextNotifications() throws Exception {
        String header = OutgoingEmail.sender(settings("Race Tracker Platform")).toString();

        InternetAddress parsed = new InternetAddress(header);
        assertThat(parsed.getPersonal()).isEqualTo("Race Tracker Platform");
        assertThat(parsed.getAddress()).isEqualTo("noreply@example.com");
    }

    private static RaceTrackerProperties.Email settings(String fromName) {
        RaceTrackerProperties.Email settings = new RaceTrackerProperties.Email();
        settings.setFromAddress("noreply@example.com");
        settings.setFromName(fromName);
        return settings;
    }

    private static String render(String template, String linkVariable, String link) {
        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/");
        resolver.setSuffix(".html");
        resolver.setTemplateMode(TemplateMode.HTML);
        resolver.setCharacterEncoding(StandardCharsets.UTF_8.name());
        SpringTemplateEngine engine = new SpringTemplateEngine();
        engine.setTemplateResolver(resolver);
        engine.setTemplateEngineMessageSource(TestMessages.messageSource());
        Context context = new Context(Locale.ENGLISH);
        context.setVariable("firstName", "Ada");
        context.setVariable(linkVariable, link);
        context.setVariable("scheduledDate", "1 December 2026");
        return engine.process(template, context);
    }

    private static String raw(MimeMessage message) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        message.writeTo(out);
        return out.toString(StandardCharsets.UTF_8);
    }
}
