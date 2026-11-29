package com.racetracker.service;

import com.racetracker.config.RaceTrackerProperties;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.Node;
import org.jsoup.nodes.TextNode;
import org.jsoup.select.NodeTraversor;
import org.jsoup.select.NodeVisitor;
import org.springframework.mail.javamail.MimeMessageHelper;

import java.io.UnsupportedEncodingException;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.stream.Collectors;

public final class OutgoingEmail {

    private static final Set<String> BLOCK_ELEMENTS = Set.of(
        "p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "ul", "ol", "tr", "table", "blockquote");

    private OutgoingEmail() {
    }

    public static MimeMessageHelper compose(MimeMessage message, RaceTrackerProperties.Email settings,
                                            String to, String subject, String html) throws MessagingException {
        MimeMessageHelper helper = new MimeMessageHelper(
            message, MimeMessageHelper.MULTIPART_MODE_MIXED_RELATED, StandardCharsets.UTF_8.name());
        helper.setFrom(sender(settings));
        helper.setTo(to);
        helper.setSubject(subject);
        helper.setText(plainText(html), html);
        return helper;
    }

    public static InternetAddress sender(RaceTrackerProperties.Email settings) {
        String address = settings.getFromAddress();
        String name = settings.getFromName();
        try {
            return name == null || name.isBlank()
                ? new InternetAddress(address, null, StandardCharsets.UTF_8.name())
                : new InternetAddress(address, name.strip(), StandardCharsets.UTF_8.name());
        } catch (UnsupportedEncodingException e) {
            throw new IllegalStateException("UTF-8 is not supported", e);
        }
    }

    public static String plainText(String html) {
        Element body = Jsoup.parse(html).body();
        body.select("script, style, img").remove();
        String visibleText = body.text();
        for (Element link : body.select("a[href]")) {
            String href = link.attr("href").strip();
            if ((href.startsWith("https://") || href.startsWith("http://")) && !visibleText.contains(href)) {
                link.appendText(" <" + href + ">");
            }
        }

        StringBuilder text = new StringBuilder();
        NodeTraversor.traverse(new NodeVisitor() {
            @Override
            public void head(Node node, int depth) {
                if (node instanceof TextNode textNode) {
                    text.append(textNode.text());
                } else if (node instanceof Element element && "br".equals(element.normalName())) {
                    text.append('\n');
                }
            }

            @Override
            public void tail(Node node, int depth) {
                if (node instanceof Element element && BLOCK_ELEMENTS.contains(element.normalName())) {
                    text.append("\n\n");
                }
            }
        }, body);

        return text.toString().lines()
            .map(line -> line.replaceAll("[ \\t\\u00A0]+", " ").strip())
            .collect(Collectors.joining("\n"))
            .replaceAll("\n{3,}", "\n\n")
            .strip();
    }
}
