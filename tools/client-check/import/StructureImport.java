package dev.gameragent.importer;

import com.google.gson.Gson;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.AlertScreen;
import net.minecraft.client.gui.screens.BackupConfirmScreen;
import net.minecraft.client.gui.screens.ConfirmScreen;
import net.minecraft.client.gui.screens.DatapackLoadFailureScreen;
import net.minecraft.client.gui.screens.RecoverWorldDataScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.nbt.Tag;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.Mirror;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.levelgen.structure.templatesystem.BlockIgnoreProcessor;
import net.minecraft.world.level.levelgen.structure.templatesystem.StructurePlaceSettings;
import net.minecraft.world.level.storage.LevelResource;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.RenderFrameEvent;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.server.ServerStartedEvent;
import net.neoforged.neoforge.event.server.ServerStoppedEvent;

@Mod(value = "pi_structure_import", dist = Dist.CLIENT)
public final class StructureImport {
    record Plan(String name, String dimension, int rotation, int[] at) {}
    record Result(boolean saved, boolean stopped, int joins, String failure) {}

    private final Path dir = Path.of("").toRealPath();
    private final Path copy = dir.resolve("saves/Copy");
    private final Gson json = new Gson();
    private final Plan plan;
    private boolean opening;
    private volatile int joins;
    private volatile boolean stopped, saved;
    private volatile String failure;

    public StructureImport() throws IOException {
        plan = json.fromJson(Files.readString(dir.resolve("import-plan.json")), Plan.class);
        require(copy.toRealPath().equals(copy), "IMPORT_DIRECTORY");
        NeoForge.EVENT_BUS.addListener(this::frame);
        NeoForge.EVENT_BUS.addListener(this::started);
        NeoForge.EVENT_BUS.addListener(this::login);
        NeoForge.EVENT_BUS.addListener(this::stopped);
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new IllegalStateException(message);
    }

    private void login(PlayerEvent.PlayerLoggedInEvent event) { joins++; }
    private void stopped(ServerStoppedEvent event) { stopped = true; }

    private void report() throws IOException {
        var result = new Result(saved, stopped, joins, failure);
        Files.writeString(dir.resolve("import-result.json"), json.toJson(result), StandardOpenOption.CREATE_NEW);
    }

    private void reject(Minecraft client, String reason) {
        if (failure != null) return;
        failure = reason;
        try { report(); } catch (IOException error) { error.printStackTrace(); }
        client.stop();
    }

    private void frame(RenderFrameEvent.Post event) {
        var client = Minecraft.getInstance();
        if (opening) {
            if (client.screen instanceof BackupConfirmScreen || client.screen instanceof ConfirmScreen
                || client.screen instanceof AlertScreen || client.screen instanceof DatapackLoadFailureScreen
                || client.screen instanceof RecoverWorldDataScreen)
                reject(client, "WORLD_CONFIRMATION_REQUIRED: " + client.screen.getClass().getSimpleName());
            return;
        }
        if (!(client.screen instanceof TitleScreen) || client.getOverlay() != null) return;
        opening = true;
        try {
            var storage = client.getLevelSource();
            require(client.gameDirectory.toPath().toRealPath().equals(dir)
                && storage.getBaseDir().toRealPath().equals(dir.resolve("saves"))
                && storage.levelExists("Copy"), "IMPORT_DIRECTORY");
            try (var access = storage.validateAndCreateAccess("Copy")) {
                access.renameLevel(plan.name());
            }
            client.createWorldOpenFlows().openWorld("Copy", () -> reject(client, "WORLD_OPEN_CANCELLED"));
        } catch (Exception error) {
            reject(client, "WORLD_OPEN_FAILED: " + error);
        }
    }

    private void started(ServerStartedEvent event) {
        var server = event.getServer();
        var serverThread = server.getRunningThread();
        // Stop before the first tick permits a client login. The render thread
        // will still be waiting for readiness, so exit after shutdown completes.
        new Thread(() -> {
            try {
                serverThread.join();
                report();
                System.exit(saved && stopped && joins == 0 && failure == null ? 0 : 1);
            } catch (Exception error) {
                error.printStackTrace();
                System.exit(1);
            }
        }, "structure-import-exit").start();
        try {
            require(serverThread == Thread.currentThread()
                && server.getWorldPath(LevelResource.ROOT).toRealPath().equals(copy), "IMPORT_DIRECTORY");
            require(server.getPlayerCount() == 0, "UNEXPECTED_LOGIN");
            require(plan.name().equals(server.getWorldData().getLevelName()), "WORLD_NAME");
            place(server);
            saved = server.saveEverything(false, true, true);
            require(server.getPlayerCount() == 0, "UNEXPECTED_LOGIN");
        } catch (Exception error) {
            failure = error.toString();
        } finally {
            server.halt(false);
        }
    }

    private void place(MinecraftServer server) throws IOException {
        var key = switch (plan.dimension()) {
            case "overworld" -> Level.OVERWORLD;
            case "the_nether" -> Level.NETHER;
            case "the_end" -> Level.END;
            default -> throw new IllegalArgumentException("IMPORT_DIMENSION");
        };
        var level = server.getLevel(key);
        require(level != null, "DIMENSION_UNAVAILABLE");
        var nbt = NbtIo.readCompressed(dir.resolve("structure.nbt"), NbtAccounter.unlimitedHeap());
        for (var entry : nbt.getList("palette", Tag.TAG_COMPOUND)) {
            var block = ((net.minecraft.nbt.CompoundTag) entry).getString("Name");
            require(BuiltInRegistries.BLOCK.containsKey(ResourceLocation.parse(block)), "UNKNOWN_BLOCK: " + block);
        }
        var template = server.getStructureManager().readStructure(nbt);
        var at = new BlockPos(plan.at()[0], plan.at()[1], plan.at()[2]);
        var rotation = Rotation.values()[plan.rotation() / 90];
        // The saved corner includes empty margins and is always the minimum
        // corner after rotation. Minecraft places relative to local zero.
        var pos = template.getZeroPositionWithTransform(at, Mirror.NONE, rotation);
        var size = template.getSize(rotation);
        var end = at.offset(size.getX() - 1, size.getY() - 1, size.getZ() - 1);
        require(level.isInWorldBounds(at) && level.isInWorldBounds(end), "OUTSIDE_WORLD");
        for (int x = at.getX() >> 4; x <= (end.getX() >> 4); x++)
            for (int z = at.getZ() >> 4; z <= (end.getZ() >> 4); z++)
                level.getChunk(x, z);
        var settings = new StructurePlaceSettings().setRotation(rotation).setIgnoreEntities(true)
            .addProcessor(new BlockIgnoreProcessor(List.of(Blocks.STRUCTURE_VOID)));
        require(template.placeInWorld(level, pos, pos, settings, RandomSource.create(), 2), "PLACEMENT_FAILED");
    }
}
