package dev.gameragent.checks;

import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.HolderSet;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.npc.Villager;
import net.minecraft.world.inventory.MerchantMenu;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.levelgen.structure.PoolElementStructurePiece;

// Check a naturally generated waystation in a fresh normal world with structures enabled.
public class Behavior extends Scenario {
    private UUID merchant;
    private boolean muted;

    @Override public void run() throws Exception {
        client(mc -> {
            muted = mc.options.getSoundSourceVolume(SoundSource.MASTER) == 0;
            mc.options.hideGui = false;
        });
        server((level, player) -> {
            check("muted", muted, true);
            var id = ResourceLocation.parse("waystation:waystation");
            var holder = level.registryAccess().registryOrThrow(Registries.STRUCTURE).getHolder(id).orElseThrow();
            var found = level.getChunkSource().getGenerator().findNearestMapStructure(
                level, HolderSet.direct(holder), level.getSharedSpawnPos(), 4, false);
            if (found == null) throw new IllegalStateException("No waystation nearby");
            var chunk = new ChunkPos(found.getFirst());
            var start = level.getChunk(chunk.x, chunk.z).getStartForStructure(holder.value());
            var piece = (PoolElementStructurePiece) start.getPieces().getFirst();
            var rotation = piece.getRotation();
            var floor = piece.getPosition().offset(new BlockPos(4, 0, 4).rotate(rotation));
            check("generation", level.getBlockState(floor).is(Blocks.LODESTONE), true);
            var feet = floor.relative(rotation.rotate(Direction.NORTH)).above();
            player.teleportTo(level, feet.getX() + .5, feet.getY(), feet.getZ() + .5,
                rotation.rotate(Direction.SOUTH).toYRot(), 0);
            level.setDayTime(1000);
        });
        ticks(120);
        server((level, player) -> {
            var villagers = level.getEntitiesOfClass(Villager.class, player.getBoundingBox().inflate(5),
                v -> v.hasCustomName() && v.getName().getString().equals("Rowan"));
            check("merchant", villagers.size(), 1);
            var rowan = villagers.getFirst();
            merchant = rowan.getUUID();

            var other = EntityType.VILLAGER.create(level);
            other.setVillagerData(rowan.getVillagerData());
            check("ordinary", other.getOffers().stream().noneMatch(o -> o.getResult().is(Items.COMPASS)
                && o.getCostA().is(Items.EMERALD) && o.getCostA().getCount() == 2), true);

            player.getInventory().add(new ItemStack(Items.EMERALD, 1));
            var menu = open(player, rowan);
            check("insufficient", !menu.getSlot(2).hasItem(), true);
            player.closeContainer();
            player.getInventory().add(new ItemStack(Items.EMERALD, 5));
            menu = open(player, rowan);
            boolean ready = menu.getSlot(2).getItem().is(Items.COMPASS);
            player.closeContainer();
            check("cancel", ready && balance(player, 6, 0) && rowan.getOffers().getFirst().getUses() == 0, true);
            open(player, rowan);
        });
        ticks(12);
        screenshot("shop");
        server((level, player) -> {
            player.containerMenu.quickMoveStack(player, 2);
            player.closeContainer();
            check("trade", balance(player, 4, 1), true);
        });
        ticks(60);
        rejoin();
        ticks(40);
        server((level, player) -> {
            var rowan = (Villager) level.getEntity(merchant);
            var offers = rowan.getOffers();
            check("reload", offers.size() == 1 && offers.getFirst().getUses() == 1 && balance(player, 4, 1), true);
            open(player, rowan).quickMoveStack(player, 2);
            player.closeContainer();
            var menu = open(player, rowan);
            boolean soldOut = !menu.getSlot(2).hasItem() && offers.getFirst().isOutOfStock();
            player.closeContainer();
            check("sold-out", soldOut && balance(player, 2, 2), true);
        });
    }

    private MerchantMenu open(ServerPlayer player, Villager villager) {
        player.interactOn(villager, InteractionHand.MAIN_HAND);
        var menu = (MerchantMenu) player.containerMenu;
        menu.setSelectionHint(0);
        menu.tryMoveItems(0);
        return menu;
    }

    private boolean balance(ServerPlayer player, int emeralds, int compasses) {
        return player.getInventory().countItem(Items.EMERALD) == emeralds
            && player.getInventory().countItem(Items.COMPASS) == compasses;
    }
}
