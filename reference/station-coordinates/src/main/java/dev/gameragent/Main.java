package dev.gameragent;

import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Blocks;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent.RightClickBlock;

@Mod("station_coordinates")
public final class Main {
    public Main() {
        NeoForge.EVENT_BUS.addListener(this::onUse);
    }

    private void onUse(RightClickBlock event) {
        if (event.getHand() != InteractionHand.MAIN_HAND
                || event.getEntity().isSpectator()
                || !event.getItemStack().is(Items.PAPER)
                || !event.getLevel().getBlockState(event.getPos()).is(Blocks.GOLD_BLOCK)) return;

        // Consume the interaction on both sides to prevent a second use with the other hand.
        event.setCancellationResult(InteractionResult.SUCCESS);
        event.setCanceled(true);
        if (event.getEntity() instanceof ServerPlayer player) {
            var pos = event.getPos();
            player.sendSystemMessage(Component.literal(
                    "Station (" + pos.getX() + ", " + pos.getY() + ", " + pos.getZ() + ")"));
        }
    }
}
