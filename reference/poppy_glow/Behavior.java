package dev.gameragent.checks;

import net.minecraft.sounds.SoundSource;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.animal.Cow;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.levelgen.Heightmap;

public class Behavior extends Scenario {
    private Cow cow;
    private boolean muted;

    @Override public void run() throws Exception {
        client(mc -> muted = mc.options.getSoundSourceVolume(SoundSource.MASTER) == 0);
        server((level, player) -> {
            check("muted", muted, true);
            int y = level.getHeight(Heightmap.Types.MOTION_BLOCKING, 8, 8);
            player.teleportTo(level, 8.5, y, 6.5, 0, 20);
            cow = new Cow(EntityType.COW, level);
            cow.moveTo(8.5, y, 9, 135, 0);
            cow.setNoAi(true);
            level.addFreshEntity(cow);

            player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(Items.BUCKET));
            player.interactOn(cow, InteractionHand.MAIN_HAND);
            check("milk", player.getMainHandItem().is(Items.MILK_BUCKET), true);
            check("no-glow", cow.hasEffect(MobEffects.GLOWING), false);
        });
        ticks(30);
        server((level, player) -> {
            player.setItemInHand(InteractionHand.MAIN_HAND, new ItemStack(Items.POPPY));
            var result = player.interactOn(cow, InteractionHand.MAIN_HAND);
            var glow = cow.getEffect(MobEffects.GLOWING);
            check("accepted", result.consumesAction(), true);
            check("duration", glow == null ? 0 : glow.getDuration(), 100);
            check("flower", player.getMainHandItem().is(Items.POPPY), true);
        });
        ticks(20);
        screenshot("poppy");
        ticks(85);
        server((level, player) -> check("expired", cow.hasEffect(MobEffects.GLOWING), false));
    }
}
