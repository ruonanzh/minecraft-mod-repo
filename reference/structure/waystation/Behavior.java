package dev.gameragent.checks;

import com.mojang.logging.LogUtils;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.HolderSet;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.inventory.ChestMenu;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.GameType;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.entity.ChestBlockEntity;
import net.minecraft.world.level.chunk.status.ChunkStatus;
import net.minecraft.world.level.levelgen.Heightmap;
import net.minecraft.world.level.levelgen.structure.PoolElementStructurePiece;

// Run in a fresh normal world with structures on. This sample checks the supplied waystation design.
public class Behavior extends Scenario {
    private BlockPos chest;
    private Direction front;

    @Override public void run() throws Exception {
        server(this::inspectSite);
        // Let the client render the destination after teleporting.
        ticks(140);
        screenshot("entry");
        server((level, player) -> {
            standAt(level, player, chest.relative(front));
            var box = (ChestBlockEntity) level.getBlockEntity(chest);
            // Reading inventory slots before opening the chest could roll its loot.
            var table = box.getLootTable();
            useOn(player, chest, front);
            var menu = (ChestMenu) player.containerMenu;
            var contents = menu.getContainer();
            int bread = contents.countItem(Items.BREAD);
            int apples = contents.countItem(Items.APPLE);
            int torches = contents.countItem(Items.TORCH);
            int total = 0;
            for (int i = 0; i < contents.getContainerSize(); i++) total += contents.getItem(i).getCount();
            LogUtils.getLogger().info("Supplies at {}: bread={}, apples={}, torches={}", chest, bread, apples, torches);
            check("loot", player.gameMode.getGameModeForPlayer() == GameType.SURVIVAL
                && table != null && table.location().toString().equals("waystation:chests/supplies")
                && box.getLootTable() == null && bread == 2 && apples + torches == 1 && total == 3, true);
        });
        client(mc -> mc.options.hideGui = false);
        ticks(10);
        screenshot("supplies");
        server((level, player) -> {
            var menu = (ChestMenu) player.containerMenu;
            for (int i = 0; i < menu.getContainer().getContainerSize(); i++) {
                if (menu.getSlot(i).hasItem()) menu.quickMoveStack(player, i);
            }
            player.closeContainer();
        });
        // Let the chunks around a distant site finish loading before saving the world.
        ticks(100);
        rejoin();
        server((level, player) -> {
            standAt(level, player, chest.relative(front));
            useOn(player, chest, front);
            check("persistence", player.containerMenu instanceof ChestMenu menu
                && menu.getContainer().isEmpty() && player.getInventory().countItem(Items.BREAD) == 2, true);
            player.closeContainer();
        });
    }

    private void inspectSite(ServerLevel level, ServerPlayer player) {
        var id = ResourceLocation.parse("waystation:waystation");
        var holder = level.registryAccess().registryOrThrow(Registries.STRUCTURE).getHolder(id).orElseThrow();
        var generator = level.getChunkSource().getGenerator();
        var match = generator.findNearestMapStructure(level, HolderSet.direct(holder), level.getSharedSpawnPos(), 4, false);
        if (match == null) throw new IllegalStateException("No waystation found in the search area");
        var chunk = new ChunkPos(match.getFirst());
        var start = level.getChunk(chunk.x, chunk.z).getStartForStructure(holder.value());
        if (start == null || !start.isValid()) throw new IllegalStateException("No valid structure start");
        var piece = (PoolElementStructurePiece) start.getPieces().getFirst();
        var box = piece.getBoundingBox();
        var origin = piece.getPosition();
        var rotation = piece.getRotation();
        var floor = origin.offset(new BlockPos(4, 0, 4).rotate(rotation));
        front = rotation.rotate(Direction.NORTH);
        chest = origin.offset(new BlockPos(4, 1, 6).rotate(rotation));
        var outside = floor.relative(front, 5);

        // The approach can cross the chunk boundary even when the house fits inside one chunk.
        boolean full = true;
        for (int x = box.minX() >> 4; x <= box.maxX() >> 4; x++) {
            for (int z = box.minZ() >> 4; z <= box.maxZ() >> 4; z++) {
                full &= level.getChunk(x, z).getPersistedStatus().isOrAfter(ChunkStatus.FULL);
            }
        }
        full &= level.getChunk(outside.getX() >> 4, outside.getZ() >> 4)
            .getPersistedStatus().isOrAfter(ChunkStatus.FULL);
        check("generation", full && level.getServer().getWorldData().worldGenOptions().generateStructures()
            && start.getPieces().size() == 1 && holder.value().biomes().contains(level.getBiome(floor))
            && level.getBlockState(floor).is(Blocks.LODESTONE) && level.getBlockState(floor.above(8)).is(Blocks.DARK_OAK_SLAB)
            && level.getBlockEntity(chest) instanceof ChestBlockEntity, true);

        int supported = 0;
        for (int x = 1; x <= 7; x++) for (int z = 0; z <= 7; z++) {
            var below = origin.offset(new BlockPos(x, -1, z).rotate(rotation));
            if (level.getBlockState(below).isFaceSturdy(level, below, Direction.UP)) supported++;
        }
        int y = level.getHeight(Heightmap.Types.MOTION_BLOCKING_NO_LEAVES, outside.getX(), outside.getZ());
        var feet = new BlockPos(outside.getX(), y, outside.getZ());
        boolean clear = Math.abs(y - 1 - floor.getY()) <= 1 && walkable(level, feet);
        for (int d = 4; d >= -1; d--) clear &= walkable(level, floor.relative(front, d).above());
        LogUtils.getLogger().info("Waystation at {} rotation={} support={}/56 outside={} clear={}",
            floor, rotation, supported, feet, clear);
        check("terrain", clear && supported == 56, true);
        level.setDayTime(1000);
        standAt(level, player, feet);
    }

    private static boolean walkable(ServerLevel level, BlockPos feet) {
        return level.getBlockState(feet.below()).isFaceSturdy(level, feet.below(), Direction.UP)
            && level.getBlockState(feet).getCollisionShape(level, feet).isEmpty()
            && level.getBlockState(feet.above()).getCollisionShape(level, feet.above()).isEmpty()
            && level.getFluidState(feet).isEmpty();
    }

    private void standAt(ServerLevel level, ServerPlayer player, BlockPos feet) {
        player.teleportTo(level, feet.getX() + .5, feet.getY(), feet.getZ() + .5, front.getOpposite().toYRot(), 0);
    }
}
