package dev.gameragent.checks;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.inventory.InventoryMenu;
import net.minecraft.world.item.ItemStack;

import net.neoforged.neoforge.gametest.*;
import net.minecraft.gametest.framework.*;
import net.minecraft.world.inventory.*;
import net.neoforged.neoforge.common.util.FakePlayerFactory;
import net.neoforged.fml.ModList;
import java.nio.file.*;
public final class Probe {
    public final GameTestHelper h;
    public final net.minecraft.server.level.ServerLevel level;
    public final net.neoforged.neoforge.common.util.FakePlayer player;
    private final String test;
    private final java.util.Map<String,Object> report = new java.util.LinkedHashMap<>();
    private final java.util.List<Object> observations = new ArrayList<>();
    private boolean deferred, finished;

    private Probe(GameTestHelper helper, String name) throws Exception {
        h = helper;
        test = name;
        level = h.getLevel();
        player = new net.neoforged.neoforge.common.util.FakePlayer(level,
            new com.mojang.authlib.GameProfile(java.util.UUID.randomUUID(), "Probe"));
        player.setGameMode(net.minecraft.world.level.GameType.SURVIVAL);
        if (player.isCreative() || player.isSpectator()) throw new IllegalStateException("SURVIVAL_REQUIRED");
        var info = ModList.get().getModContainerById(System.getenv("PI_GT_MOD")).orElseThrow().getModInfo();
        var jar = info.getOwningFile().getFile().getFilePath().toRealPath();
        report.put("runId", System.getenv("PI_GT_RUN"));
        report.put("test", name);
        report.put("modId", info.getModId());
        report.put("version", info.getVersion().toString());
        report.put("jar", jar.toString());
        report.put("jarSha256", java.util.HexFormat.of().formatHex(
            java.security.MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(jar))));
        report.put("server", level.getServer().getClass().getName());
        report.put("headless", java.awt.GraphicsEnvironment.isHeadless());
        report.put("observations", observations);
    }

    static void run(GameTestHelper helper, String name, java.util.function.Consumer<Probe> body) {
        try {
            Probe p = new Probe(helper, name);
            body.accept(p);
            if (!p.deferred) p.done();
        } catch (Throwable e) {
            e.printStackTrace();
            helper.fail(e.toString());
        }
    }

    public void check(String name, Object actual, Object expected) {
        if (finished || name.isBlank()) throw new IllegalStateException("INVALID_OBSERVATION");
        boolean pass = java.util.Objects.equals(actual, expected);
        observations.add(java.util.Map.of("name", name, "actual", String.valueOf(actual),
            "expected", String.valueOf(expected), "pass", pass));
        if (!pass) h.fail(name + " expected " + expected + " got " + actual);
    }

    public void defer() { deferred = true; }

    public void done() {
        if (finished || observations.isEmpty()) h.fail("Expected observations in " + test);
        finished = true;
        try {
            Files.writeString(Path.of("case-" + test + ".json"), new com.google.gson.Gson().toJson(report),
                StandardOpenOption.CREATE_NEW);
        } catch (java.io.IOException e) {
            h.fail(e.toString());
        }
        h.succeed();
    }

    public static ItemStack item(String id, int count) {
        return new ItemStack(BuiltInRegistries.ITEM.getOptional(ResourceLocation.parse(id)).orElseThrow(), count);
    }
    public static String id(ItemStack stack) {
        return stack.isEmpty() ? "empty" : BuiltInRegistries.ITEM.getKey(stack.getItem()).toString();
    }

    public static String count(ItemStack stack) {
        return Integer.toString(stack.isEmpty() ? 0 : stack.getCount());
    }

    public static String slots(List<ItemStack> stacks) {
        List<String> ids = new ArrayList<>();
        for (ItemStack stack : stacks) ids.add(id(stack));
        return String.join(",", ids);
    }

    // Craft in the player's own 2x2 inventory grid, the same way a player does in the inventory screen.
    public static Craft craftInInventoryGrid(ServerPlayer p, String... grid) {
        if (grid.length != 4) throw new IllegalArgumentException("GRID_4_REQUIRED");
        var menu = new InventoryMenu(p.getInventory(), false, p);
        for (int i = 0; i < 4; i++)
            if (!grid[i].isEmpty()) menu.getSlot(InventoryMenu.CRAFT_SLOT_START + i).set(item(grid[i], 1));
        var slot = menu.getSlot(InventoryMenu.RESULT_SLOT);
        var result = slot.getItem().copy();
        if (!result.isEmpty()) {
            if (!slot.mayPickup(p)) throw new IllegalStateException("RESULT_LOCKED");
            slot.onTake(p, slot.remove(result.getCount()));
        }
        List<ItemStack> remaining = new ArrayList<>();
        for (int i = 0; i < 4; i++) remaining.add(menu.getSlot(InventoryMenu.CRAFT_SLOT_START + i).getItem().copy());
        return new Craft(result, remaining);
    }

    public record Craft(ItemStack output,List<ItemStack> remaining){}
    public static ItemStack craft(ServerPlayer p,String... grid){
        return craftDetailed(p,grid).output();
    }
    public static Craft craftDetailed(ServerPlayer p,String... grid){
        if(grid.length!=9 || p.isCreative() || p.isSpectator())throw new IllegalArgumentException("SURVIVAL_GRID_REQUIRED");
        var menu=new CraftingMenu(0,p.getInventory(),ContainerLevelAccess.create(p.serverLevel(),p.blockPosition()));
        for(int i=0;i<9;i++)if(!grid[i].isEmpty())menu.getSlot(i+1).set(item(grid[i],1));
        var slot=menu.getSlot(0);
        var result=slot.getItem().copy();
        if(!result.isEmpty()){
            if(!slot.mayPickup(p))throw new IllegalStateException("RESULT_LOCKED");
            slot.onTake(p,slot.remove(result.getCount()));
        }
        List<ItemStack> remaining=new ArrayList<>();
        for(int i=1;i<=9;i++)remaining.add(menu.getSlot(i).getItem().copy());
        return new Craft(result,remaining);
    }
}
