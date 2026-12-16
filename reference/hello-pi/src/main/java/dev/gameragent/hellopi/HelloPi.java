package dev.gameragent.hellopi;

import com.mojang.logging.LogUtils;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import net.minecraft.ChatFormatting;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.network.chat.Component;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.ScreenEvent;
import net.neoforged.neoforge.common.NeoForge;
import org.slf4j.Logger;

@Mod(value = "hello_pi", dist = Dist.CLIENT)
public final class HelloPi {
    private static final Logger LOG = LogUtils.getLogger();
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm:ss", Locale.ROOT);
    private static final Component LABEL = Component.literal("Hello Pi").withStyle(ChatFormatting.YELLOW);
    private Button button;
    private boolean showTime;
    private long lastSecond = -1;

    public HelloPi() {
        NeoForge.EVENT_BUS.addListener(this::onInit);
        NeoForge.EVENT_BUS.addListener(this::onRender);
        LOG.info("[Hello Pi] Client initialized");
    }

    private void onInit(ScreenEvent.Init.Post event) {
        if (!(event.getScreen() instanceof TitleScreen)) return;
        button = Button.builder(LABEL, clicked -> {
            showTime = !showTime;
            refresh();
            LOG.info("[Hello Pi] Clock {}", showTime ? "ON" : "OFF");
        }).bounds(5, 5, 62, 18).build();
        refresh();
        event.addListener(button);
        LOG.info("[Hello Pi] Title button ready");
    }

    private void onRender(ScreenEvent.Render.Pre event) {
        if (showTime && button != null && event.getScreen() instanceof TitleScreen
                && System.currentTimeMillis() / 1000L != lastSecond) {
            refresh();
        }
    }

    private void refresh() {
        lastSecond = System.currentTimeMillis() / 1000L;
        button.setMessage(showTime
                ? Component.literal(LocalTime.now().format(CLOCK)).withStyle(ChatFormatting.AQUA)
                : LABEL);
    }
}
