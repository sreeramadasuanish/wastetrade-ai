package com.example.SARVAM_AI_HACK.ai;

import com.example.SARVAM_AI_HACK.ai.ReadingService.Session;
import com.example.SARVAM_AI_HACK.dto.ai.Negotiation.*;
import com.example.SARVAM_AI_HACK.exception.*;
import com.example.SARVAM_AI_HACK.service.NegotiationFacts;
import com.example.SARVAM_AI_HACK.service.NegotiationFacts.Snapshot;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.*;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

@Service
@RequiredArgsConstructor
public class NegotiationAssistant {
    private final NegotiationFacts facts;
    private final EditorSettings limits;
    private final ReadingService reading;
    private final SarvamClient client;
    private final SarvamProperties properties;
    @Value("${ai.negotiation.enabled:false}") private boolean active;
    @Value("${sarvam.negotiation.model:sarvam-105b-conversations}") private String model;
    @Value("${ai.negotiation.history-limit:12}") private int historyLimit;
    @Value("${ai.negotiation.max-tokens:256}") private int tokens;
    private static final ObjectMapper JSON=JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY,DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();

    public boolean enabled() {
        return active && properties.isConfigured() && Set.of("sarvam-105b-conversations","sarvam-105b").contains(model)
                && historyLimit>=2 && historyLimit<=30 && tokens>=64 && tokens<=1024;
    }

    private static final String SUMMARY = """
            Review the supplied anonymous chronological negotiation. Select the most useful supported comparison
            from highlights. Return only JSON {"revision":1,"highlight":"LATEST"} replacing revision with
            the last revision number and highlight with the selected key. No other fields or commentary.
            """;
    private static final String SUGGEST = """
            Help the viewer prepare editable terms. Select a price key from prices and quantity key from sizes.
            Use only the provided anchors in INR. Prefer a compromise if the parties disagree, respect reduced
            capacity and do not imply any market price. For an initial offer revision is 0, otherwise it is the
            last revision number. Return only JSON {"revision":0,"price":"LISTED","size":"LIMIT"} using the
            selected keys. Never output numbers for price or size or add commentary.
            """;

    private Snapshot load(Request r,Session s,boolean summary) {
        EditorSettings.require(enabled());
        if (!AiService.SUPPORTED_TRANSLATE_TARGET_CODES.contains(r.locale()))
            throw new BadRequestException("Unsupported language.");
        return facts.read(s.user(),r,summary,historyLimit);
    }

    private static ConflictException stale() {
        return new ConflictException("Trading conditions changed. Review the latest terms and try again.");
    }

    // A change detector only. It confers no permission and never enters an offer or deal request.
    private static String marker(Snapshot snapshot,Request r,Session s) {
        return UUID.nameUUIDFromBytes(JSON.writeValueAsBytes(List.of(snapshot,r,s.user().id()))).toString();
    }

    public void review(Request request,Session session,String expected,boolean summary) {
        try {
            var current=load(request,session,summary);
            if (!marker(current,request,session).equals(expected)) throw stale();
        } catch (ForbiddenException | ResourceNotFoundException changed) { throw stale(); }
    }

    public Preview generate(Request r, Session s, boolean summary) {
        var before=load(r,s,summary);
        return limits.limited(s,summary?"negotiation summary":"negotiation suggestion",r,12,()->{
            var history=before.history();
            var context=new LinkedHashMap<String,Object>();
            context.put("locale",r.locale());
            context.put("viewer",before.viewer());
            context.put("unit",before.unit());
            var turns=new ArrayList<Object>();
            for (var rev:history) turns.add(Map.of("revision",turns.size()+1,"party",rev.party(),
                    "quantity",rev.quantity(),"price",rev.pricePerUnit(),"status",rev.status()));
            context.put("history",turns);
            var comparisons=comparisons(history);
            var prices=new LinkedHashMap<String,BigDecimal>();
            var sizes=new LinkedHashMap<String,BigDecimal>();
            var snapshot=marker(before,r,s);
            if (summary) context.put("highlights",comparisons.keySet());
            else {
                prices.put("LISTED",before.price());
                sizes.put("LIMIT",before.maximum());
                if (!history.isEmpty()) {
                    var last=history.getLast();
                    var offered=new BigDecimal(last.pricePerUnit());
                    var anchor=history.size()>1 ? new BigDecimal(history.get(history.size()-2).pricePerUnit()) : before.price();
                    prices.put("LATEST",offered);
                    if (history.size()>1) prices.put("PREVIOUS",anchor);
                    var midpoint=offered.add(anchor).divide(BigDecimal.TWO,2,RoundingMode.HALF_UP);
                    if (midpoint.compareTo(offered)!=0 && midpoint.compareTo(anchor)!=0) prices.put("MIDPOINT",midpoint);
                    sizes.put("LATEST",new BigDecimal(last.quantity()).min(before.maximum()));
                } else {
                    var half=before.maximum().divide(BigDecimal.TWO,3,RoundingMode.DOWN);
                    if (half.signum()>0) sizes.put("HALF",half);
                }
                context.put("prices",strings(prices));
                context.put("sizes",strings(sizes));
                context.put("available",before.available().toPlainString());
            }
            String raw=client.negotiationChat(model,summary?SUMMARY:SUGGEST,JSON.writeValueAsString(context),tokens);
            JsonNode output;
            try { output=JSON.readTree(raw); }
            catch (tools.jackson.core.JacksonException e) { throw EditorSettings.invalid(); }
            if (!output.isObject() || output.size()!=(summary?2:3)
                    || !output.path("revision").isInt() || output.path("revision").asInt()!=history.size())
                throw EditorSettings.invalid();
            reading.verifySession(s);
            review(r,s,snapshot,summary);
            if (summary) {
                var reason=output.path("highlight").asString("");
                if (!comparisons.containsKey(reason)) throw EditorSettings.invalid();
                return preview(before,snapshot,reason,comparisons.get(reason),null,true);
            }
            var priceKey=output.path("price").asString("");
            var sizeKey=output.path("size").asString("");
            var price=prices.get(priceKey);
            var quantity=sizes.get(sizeKey);
            if (price==null || quantity==null || quantity.signum()<=0 || quantity.compareTo(before.maximum())>0)
                throw EditorSettings.invalid();
            if (before.ceiling()!=null && (price.compareTo(before.floor())<0 || price.compareTo(before.ceiling())>0))
                return preview(before,snapshot,"BUDGET","The selected price is outside your linked budget. Review the price manually.",null,false);
            String explanation=switch(priceKey) {
                case "MIDPOINT" -> history.size()>1 ? "Halfway between the last two unit prices." :
                        "Halfway between the latest offer and the listing price.";
                case "PREVIOUS" -> "Uses your previous unit price.";
                case "LATEST" -> "Keeps the latest proposed unit price.";
                default -> "Uses the current listing price.";
            };
            if (r.draft()!=null && r.draft().quantity()!=null && new BigDecimal(r.draft().quantity()).signum()>0
                    && new BigDecimal(r.draft().quantity()).compareTo(quantity)<0) {
                quantity=new BigDecimal(r.draft().quantity());
                sizeKey="DRAFT";
            }
            explanation+=" "+switch(sizeKey) {
                case "HALF" -> "Uses half the current limit, rounded down.";
                case "LATEST" -> "Uses the last quantity up to the current limit.";
                case "DRAFT" -> "Keeps your smaller draft quantity.";
                default -> "Uses the current stock and demand limit.";
            };
            if (r.draft()!=null && r.draft().pricePerUnit()!=null) {
                int difference=price.compareTo(new BigDecimal(r.draft().pricePerUnit()));
                if (difference!=0) explanation+=difference>0?" Above your draft price.":" Below your draft price.";
            }
            var terms=new Terms(quantity.setScale(3).toPlainString(),price.setScale(2).toPlainString(),
                    quantity.multiply(price).setScale(2,RoundingMode.HALF_UP).toPlainString(),priceKey,sizeKey);
            return preview(before,snapshot,priceKey,explanation,terms,false);
        });
    }

    private static Map<String,String> strings(Map<String,BigDecimal> values) {
        var out=new LinkedHashMap<String,String>();
        values.forEach((key,value)->out.put(key,value.toPlainString()));
        return out;
    }

    private static Map<String,String> comparisons(List<Revision> history) {
        var options=new LinkedHashMap<String,String>();
        if (history.isEmpty()) return options;
        var last=history.getLast();
        options.put("LATEST",last.party()+" proposed "+last.quantity()+" units at INR "+last.pricePerUnit()+" per unit.");
        if (history.size()>1) {
            var prior=history.get(history.size()-2);
            options.put("PRICE","Unit price moved from INR "+prior.pricePerUnit()+" to INR "+last.pricePerUnit()+".");
            options.put("QUANTITY","Quantity moved from "+prior.quantity()+" to "+last.quantity()+".");
        }
        return options;
    }

    private static Preview preview(Snapshot s,String marker,String reason,String text,Terms terms,boolean summary) {
        return new Preview(marker,s.unit(),s.available().toPlainString(),s.maximum().toPlainString(),
                summary?null:s.price().toPlainString(),s.history(),s.earlier(),s.next(),reason,
                text+(s.constraint()==null?"":" "+s.constraint()),terms);
    }
}
