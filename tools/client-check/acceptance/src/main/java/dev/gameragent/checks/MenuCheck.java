package dev.gameragent.checks;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.mojang.logging.LogUtils;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;
import javax.imageio.ImageIO;
import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Screenshot;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.fml.ModList;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.RenderFrameEvent;
import net.neoforged.neoforge.client.gui.ModListScreen;
import net.neoforged.neoforge.common.NeoForge;

@Mod(value = "pi_menu_check", dist = Dist.CLIENT)
public final class MenuCheck {
    record Plan(String runId, String id, String minecraft, String neoforge, String mod,
                String version, String jar, String sha256, String label, List<String> steps) {}
    private final Gson gson = new GsonBuilder().setPrettyPrinting().create();
    private final List<Map<String,Object>> observations = new ArrayList<>();
    private final Map<String,Object> result = new LinkedHashMap<>();
    private final long started = System.nanoTime();
    private final Path game;
    private final Path evidence;
    private final Plan plan;
    private int index;
    private long readySince, nextAt, deadline;
    private boolean done;
    private String previousClock;
    private int x, y, w, h;
    private Map<String,Object> current;

    public MenuCheck() throws IOException {
        game = Path.of("").toRealPath();
        evidence = game.resolve("evidence");
        plan = gson.fromJson(Files.readString(game.resolve("scenario.json")), Plan.class);
        require((game.getFileName().toString().equals("client") ? game.getParent() : game).getFileName().toString().equals(plan.runId()), "BAD_RUN_ID");
        require(!plan.steps().isEmpty(), "EMPTY_PLAN");
        Files.createDirectory(evidence);
        result.put("runId", plan.runId());
        result.put("scenario", plan.id());
        result.put("observations", observations);
        NeoForge.EVENT_BUS.addListener(this::frame);
    }

    private static void require(boolean condition, String reason) {
        if (!condition) throw new IllegalStateException(reason);
    }
    private long ms() { return (System.nanoTime() - started) / 1_000_000L; }
    private static String digest(Path path) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(path)));
    }
    private static String version(String id) {
        return ModList.get().getModContainerById(id).orElseThrow().getModInfo().getVersion().toString();
    }
    private void checkJar() throws Exception {
        require(ModList.get().isLoaded(plan.mod()), "MOD_MISSING");
        Path actual = ModList.get().getModFileById(plan.mod()).getFile().getFilePath().toRealPath();
        Path expected = game.resolve("mods").resolve(plan.jar());
        require(expected.equals(actual), "UNEXPECTED_JAR_SOURCE");
        String sha = digest(actual);
        current.put("sha256", sha);
        current.put("loadedFrom", actual.toString());
        current.put("modVersion", version(plan.mod()));
        current.put("loader", version("neoforge"));
        current.put("minecraft", SharedConstants.getCurrentVersion().getName());
        require(plan.version().equals(version(plan.mod())), "WRONG_MOD_VERSION");
        require(plan.neoforge().equals(version("neoforge")), "WRONG_LOADER_VERSION");
        require(plan.minecraft().equals(SharedConstants.getCurrentVersion().getName()), "WRONG_GAME_VERSION");
        require(plan.sha256().equalsIgnoreCase(sha), "JAR_DIGEST_MISMATCH");
    }

    private AbstractWidget find(Screen s, Predicate<String> target) {
        List<AbstractWidget> matches = new ArrayList<>();
        List<String> labels = new ArrayList<>();
        for (var child : s.children()) {
            if (child instanceof AbstractWidget widget && widget.visible) {
                String text = widget.getMessage().getString();
                labels.add(text);
                if (target.test(text)) matches.add(widget);
            }
        }
        current.put("labels", labels);
        current.put("matches", matches.size());
        require(matches.size() == 1, matches.isEmpty() ? "WIDGET_MISSING" : "DUPLICATE_WIDGET");
        var widget = matches.getFirst();
        require(widget.active, "WIDGET_DISABLED");
        require(widget.getX() >= 0 && widget.getY() >= 0 && widget.getWidth() > 0 && widget.getHeight() > 0
            && widget.getX() + widget.getWidth() <= s.width && widget.getY() + widget.getHeight() <= s.height, "WIDGET_OUTSIDE");
        current.put("text", widget.getMessage().getString());
        current.put("bounds", List.of(widget.getX(), widget.getY(), widget.getWidth(), widget.getHeight()));
        return widget;
    }
    private AbstractWidget titleWidget(Screen s, boolean clock) {
        var a = find(s, t -> t.equals(plan.label()) || t.matches("[0-9]{2}:[0-9]{2}:[0-9]{2}"));
        String text = a.getMessage().getString();
        if (w == 0) {x = a.getX(); y = a.getY(); w = a.getWidth(); h = a.getHeight();}
        require(x == a.getX() && y == a.getY() && w == a.getWidth() && h == a.getHeight(), "WIDGET_MOVED");
        if (clock) {
            require(!text.equals(plan.label()), "CLOCK_NOT_VISIBLE");
            int delta = Math.abs(LocalTime.parse(text).toSecondOfDay() - LocalTime.now().toSecondOfDay());
            require(Math.min(delta, 86400-delta) <= 2, "CLOCK_NOT_LOCAL_TIME");
        } else require(text.equals(plan.label()), "LABEL_NOT_RESTORED");
        return a;
    }
    private void click(Screen s, AbstractWidget a) {
        double cx = a.getX() + a.getWidth() / 2.0, cy = a.getY() + a.getHeight() / 2.0;
        boolean handled = s.mouseClicked(cx,cy,0);
        s.mouseReleased(cx,cy,0);
        current.put("accepted", handled);
        require(handled, "CLICK_REJECTED");
    }

    private void picture(Minecraft mc, String name, String color) throws Exception {
        Path file = evidence.resolve(name + ".png");
        try (var pixels = Screenshot.takeScreenshot(mc.getMainRenderTarget())) {
            pixels.writeToFile(file);
        }
        BufferedImage image = ImageIO.read(file.toFile());
        require(image != null && image.getWidth() > 100 && image.getHeight() > 80, "BAD_PNG");
        int width = image.getWidth(), height = image.getHeight();
        current.put("png", file.getFileName().toString());
        current.put("size", List.of(width, height));
        current.put("pngSha256", digest(file));
        int min = 255, max = 0;
        for (int a = 0; a < width; a += 11) for (int b = 0; b < height; b += 11) {
            int green = (image.getRGB(a,b) >> 8) & 255;
            min = Math.min(min, green); max = Math.max(max, green);
        }
        require(max - min >= 32, "FLAT_FRAME");
        if (color == null) return;
        double scale = mc.getWindow().getGuiScale();
        int hits = 0;
        for (int a = (int)((x+2)*scale); a < Math.min(width, (int)((x+w-2)*scale)); a++)
            for (int b = (int)((y+2)*scale); b < Math.min(height,(int)((y+h-2)*scale)); b++) {
                int rgb = image.getRGB(a,b);
                int r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, blue = rgb & 255;
                if (g > 190 && ("aqua".equals(color) ? blue > 190 && r < 160 : r > 190 && blue < 160)) hits++;
            }
        current.put("color", color);
        current.put("colorPixels", hits);
        require(hits >= 6, "WIDGET_NOT_RENDERED_" + color);
    }

    private void frame(RenderFrameEvent.Post event) {
        if (done) return;
        Minecraft mc = Minecraft.getInstance();
        Screen screen = mc.screen;
        long t = ms();
        try {
            if (t > 90_000) throw new IllegalStateException("CLIENT_TIMEOUT");
            if (t < nextAt) return;
            if (deadline != 0 && t > deadline) throw new IllegalStateException("STEP_TIMEOUT_" + plan.steps().get(index));
            if (screen == null || mc.getOverlay() != null) {readySince = 0; return;}
            if (index == 0) {
                if (!(screen instanceof TitleScreen)) return;
                if (readySince == 0) readySince = t;
                if (t - readySince < 2600) return;
                require(mc.gameDirectory.toPath().toRealPath().equals(game), "WRONG_RUN_DIRECTORY");
            }
            String step = plan.steps().get(index);
            current = new LinkedHashMap<>();
            current.put("step", step);
            current.put("ms", t);
            current.put("screen", screen.getClass().getSimpleName());
            boolean mods = step.equals("mods") || step.equals("back");
            if (mods ? !(screen instanceof ModListScreen) : !(screen instanceof TitleScreen)) return;
            String name = String.format(java.util.Locale.ROOT, "%02d-%s",index + 1,step);
            switch (step) {
                case "loaded" -> checkJar();
                case "label" -> {
                    titleWidget(screen, false);
                    picture(mc, name, "yellow");
                }
                case "click-label" -> click(screen, titleWidget(screen,false));
                case "clock", "advance", "still-on" -> {
                    String text = titleWidget(screen,true).getMessage().getString();
                    if (step.equals("advance")) {
                        if (text.equals(previousClock)) return;
                        int diff = Math.floorMod(LocalTime.parse(text).toSecondOfDay()
                                - LocalTime.parse(previousClock).toSecondOfDay(), 86400);
                        require(diff >= 1 && diff <= 5, "CLOCK_JUMP");
                        current.put("deltaSeconds", diff);
                    }
                    previousClock = text;
                    picture(mc, name, "aqua");
                }
                case "open-mods" -> click(screen, find(screen, "Mods"::equals));
                case "mods" -> {
                    find(screen, "Done"::equals);
                    picture(mc, name, null);
                }
                case "back" -> click(screen, find(screen, "Done"::equals));
                case "click-clock" -> click(screen, titleWidget(screen,true));
                default -> throw new IllegalStateException("UNKNOWN_STEP");
            }
            current.put("pass",true);
            observations.add(current);
            current = null;
            index++;
            if (index == plan.steps().size()) {finish(mc,"PASS",null); return;}
            nextAt = ms() + (step.equals("back") ? 650 : step.equals("clock") ? 1100 : 220);
            deadline = nextAt + 5500;
        } catch (Exception e) {
            if (current == null) current = new LinkedHashMap<>();
            current.put("step", index < plan.steps().size() ? plan.steps().get(index) : "finish");
            current.put("pass", false);
            current.put("screen",screen == null ? "none" : screen.getClass().getSimpleName());
            try {picture(mc,"failure",null);} catch(Exception ignored) { current.put("captureFailed",true); }
            observations.add(current);
            finish(mc,"FAIL",e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
        }
    }
    private void finish(Minecraft mc, String state, String reason) {
        done = true;
        result.put("status",state);
        result.put("passed",index);
        result.put("expected",plan.steps().size());
        result.put("durationMs",ms());
        if (reason != null) result.put("reason",reason);
        try {
            Path tmp = game.resolve("report.tmp");
            Files.writeString(tmp,gson.toJson(result));
            Files.move(tmp,game.resolve("report.json"),StandardCopyOption.ATOMIC_MOVE);
            LogUtils.getLogger().info("[Pi menu check] {} {} {}/{} {}",plan.runId(),state,index,plan.steps().size(),reason);
        } catch (IOException e) {
            LogUtils.getLogger().error("[Pi menu check] Cannot write report",e);
        } finally { mc.stop(); }
    }
}
