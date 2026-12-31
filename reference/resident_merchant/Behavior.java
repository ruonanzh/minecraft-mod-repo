package dev.gameragent.checks;

import java.util.UUID;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.npc.WanderingTrader;
import net.minecraft.world.inventory.MerchantMenu;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.levelgen.Heightmap;

public class Behavior extends Scenario {
    private UUID miller;
    private boolean muted;

    @Override public void run() throws Exception {
        client(mc -> {
            muted = mc.options.getSoundSourceVolume(SoundSource.MASTER) == 0;
            mc.options.hideGui = false;
        });
        server((level, player) -> {
            check("muted", muted, true);
            // Start after day zero. A missing saved day would reset stock on the next login.
            level.setDayTime(25000);
            int y = level.getHeight(Heightmap.Types.MOTION_BLOCKING, 8, 8);
            player.teleportTo(level, 8.5, y, 8.5, 0, 0);
            var source = player.createCommandSourceStack().withPermission(4);
            level.getServer().getCommands().performPrefixedCommand(source, "summon resident_merchant:miller ~ ~ ~2");
            var traders = level.getEntitiesOfClass(WanderingTrader.class, player.getBoundingBox().inflate(3));
            check("spawn", traders.size(), 1);
            if (traders.isEmpty()) return;
            var npc = traders.getFirst();
            miller = npc.getUUID();
            var offers = npc.getOffers();
            var offer = offers.getFirst();
            check("offer", offers.size() == 1 && offer.getCostA().is(Items.WHEAT) && offer.getCostA().getCount() == 5
                && offer.getResult().is(Items.BREAD) && offer.getResult().getCount() == 2 && offer.getMaxUses() == 3, true);
            player.getInventory().add(new ItemStack(Items.WHEAT, 25));
        });
        if (miller == null) return;
        ticks(30);
        server((level, player) -> open(player, (WanderingTrader) level.getEntity(miller)));
        ticks(12);
        screenshot("miller");
        server((level, player) -> {
            player.containerMenu.quickMoveStack(player, 2);
            player.closeContainer();
            check("sale", balance(player, 20, 2), true);
        });
        rejoin();
        ticks(40);
        server((level, player) -> {
            var npc = (WanderingTrader) level.getEntity(miller);
            var offer = npc.getOffers().getFirst();
            check("reload", offer.getUses() == 1 && balance(player, 20, 2), true);
            for (int i = 0; i < 2; i++) {
                open(player, npc).quickMoveStack(player, 2);
                player.closeContainer();
            }
            var menu = open(player, npc);
            boolean blocked = offer.isOutOfStock() && !menu.getSlot(2).hasItem();
            player.closeContainer();
            check("sold-out", blocked && balance(player, 10, 6), true);

            level.setDayTime(49000);
            open(player, npc).quickMoveStack(player, 2);
            player.closeContainer();
            check("restock", balance(player, 5, 8), true);
            open(player, npc);
            check("same-day", npc.getOffers().getFirst().getUses(), 1);
            player.closeContainer();
        });
    }

    private MerchantMenu open(ServerPlayer player, WanderingTrader trader) {
        player.interactOn(trader, InteractionHand.MAIN_HAND);
        var menu = (MerchantMenu) player.containerMenu;
        menu.setSelectionHint(0);
        menu.tryMoveItems(0);
        return menu;
    }

    private boolean balance(ServerPlayer player, int wheat, int bread) {
        return player.getInventory().countItem(Items.WHEAT) == wheat && player.getInventory().countItem(Items.BREAD) == bread;
    }
}
