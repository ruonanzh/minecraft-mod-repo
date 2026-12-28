package dev.gameragent.checks;

import java.util.*;
import java.nio.file.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.server.IntegratedServer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.inventory.InventoryMenu;
import net.minecraft.world.inventory.CraftingMenu;
import net.minecraft.world.inventory.ContainerLevelAccess;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.phys.*;

public abstract class Scenario {
    public abstract void run() throws Exception;
    @FunctionalInterface public interface Step {
        void execute(ServerLevel level, ServerPlayer player) throws Exception;
    }
    interface Capture { void take(String name) throws Exception; }
    private final Queue<Runnable> render = new ConcurrentLinkedQueue<>();
    private volatile IntegratedServer server;
    private UUID playerId;
    private String world;
    private Capture capture;
    private int sessions;
    private CompletableFuture<Void> joined;
    private boolean opening;
    private final List<Map<String,Object>> results = new ArrayList<>();

    final CompletableFuture<Void> start(Minecraft mc,String world,Capture capture,Map<String,Object> report){
        this.world=world;
        this.capture=capture;
        report.put("checks",results);
        report.put("hidden",connected());
        report.put("inputs",inputs);
        joined=new CompletableFuture<>();
        pump(mc,report);
        return CompletableFuture.runAsync(()->{
            try { run(); } catch(Exception e){ throw new CompletionException(e); }
        });
    }

    final void pump(Minecraft mc,Map<String,Object> report){
        if(!joined.isDone()){
            if(mc.screen instanceof TitleScreen && !opening){
                opening=true;
                mc.createWorldOpenFlows().openWorld(world,()->joined.completeExceptionally(new IllegalStateException("REOPEN_FAILED")));
            }
            if(mc.screen!=null || mc.level==null || mc.player==null || mc.gameMode==null)return;
            var next=mc.getSingleplayerServer();
            if(next==null || next==server || !world.equals(next.getWorldData().getLevelName()))return;
            playerId=mc.player.getUUID();
            server=next;
            report.put("sessions",++sessions);
            joined.complete(null);
        }
        var next=render.poll();
        if(next!=null)next.run();
    }

    public final void client(Consumer<Minecraft> action) throws Exception {
        var done=new CompletableFuture<Void>();
        render.add(()->{
            try{action.accept(Minecraft.getInstance());done.complete(null);}
            catch(Throwable e){done.completeExceptionally(e);}
        });
        done.get(90,TimeUnit.SECONDS);
    }

    private static final java.util.concurrent.atomic.AtomicInteger commands = new java.util.concurrent.atomic.AtomicInteger();
    private final String channel=System.getenv("PI_CHECK_INPUT");
    private final List<Map<String,Object>> inputs=new ArrayList<>();
    private volatile boolean holding;
    private volatile boolean inputFailed;
    final boolean connected(){
        if(channel==null || channel.isBlank())return false;
        try {
            return Files.readString(Path.of(channel,"connected")).equals(Long.toString(ProcessHandle.current().pid()));
        } catch(java.io.IOException e){return false;}
    }
    final boolean acceptUse(){return holding && connected();}

    public final boolean holdUse(int ms) throws Exception {
        boolean ok=false;
        try {
            if(ms<1 || ms>10000 || !connected())throw new IllegalStateException("MODLENS_NOT_READY");
            client(mc->{
                if(mc.screen!=null || mc.player==null || mc.options.keyUse.isDown())
                    throw new IllegalStateException("INPUT_NOT_READY");
            });
            int seq=commands.incrementAndGet();
            Path tmp=Path.of(channel,seq+".tmp"), ack=Path.of(channel,seq+".sent");
            holding=true;
            Files.writeString(tmp,Integer.toString(ms));
            Files.move(tmp,Path.of(channel,seq+".go"));
            boolean[] seen=new boolean[3];
            long deadline=System.nanoTime()+TimeUnit.MILLISECONDS.toNanos(ms+15000);
            while(System.nanoTime()<deadline){
                client(mc->{
                    boolean down=mc.options.keyUse.isDown();
                    seen[0]|=down;
                    seen[1]|=seen[0] && !down;
                    seen[2]|=down && mc.player.isUsingItem();
                });
                if(seen[1] && Files.exists(ack)){
                    String id=UUID.fromString(Files.readString(ack)).toString();
                    inputs.add(Map.of("commandId",id,"holdMs",ms,"pressed",seen[0],"released",seen[1],"using",seen[2]));
                    ok=true;
                    return seen[2];
                }
                Thread.sleep(15);
            }
            throw new IllegalStateException("INPUT_NOT_OBSERVED");
        } finally {
            holding=false;
            if(!ok)inputFailed=true;
        }
    }

    public final void server(Step step) throws Exception {
        server.submit(()->{
            var player=Objects.requireNonNull(server.getPlayerList().getPlayer(playerId));
            try{step.execute(player.serverLevel(),player);}
            catch(Exception e){throw new CompletionException(e);}
        }).get(30,TimeUnit.SECONDS);
    }

    public final void ticks(int count) throws Exception {
        int[] start={0};
        server((level,p)->start[0]=server.getTickCount());
        while(true){
            int[] elapsed={0};
            server((level,p)->elapsed[0]=server.getTickCount()-start[0]);
            if(elapsed[0]>=count)return;
            Thread.sleep(20);
        }
    }

    public final void rejoin() throws Exception {
        var ready=new CompletableFuture<Void>();
        client(mc->{
            opening=false;
            joined=ready;
            mc.level.disconnect();
            mc.disconnect();
            mc.setScreen(new TitleScreen());
        });
        ready.get(90,TimeUnit.SECONDS);
    }

    public final void screenshot(String name) throws Exception {
        if(!name.matches("[a-zA-Z0-9_-]+"))throw new IllegalArgumentException("INVALID_FRAME");
        client(mc->{
            try{capture.take(name);}catch(Exception e){throw new CompletionException(e);}
        });
    }

    public final void check(String name,Object actual,Object expected){
        if(!server.isSameThread())throw new IllegalStateException("SERVER_THREAD_REQUIRED");
        results.add(Map.of("name",name,"actual",scalar(actual),"expected",scalar(expected),
            "tick",server.overworld().getGameTime(),"session",sessions));
    }
    // Evaluate after the script finishes so a failed observation does not hide later evidence.
    final String failure(){
        if(inputFailed)return "INPUT_NOT_OBSERVED";
        var limit=java.math.BigDecimal.valueOf(9007199254740991L);
        for(var row:results){
            Object actual=row.get("actual"), expected=row.get("expected");
            String detail=row.get("name")+" actual="+actual+" expected="+expected;
            if(actual instanceof Number && expected instanceof Number){
                var a=new java.math.BigDecimal(actual.toString());
                var b=new java.math.BigDecimal(expected.toString());
                if(a.abs().compareTo(limit)>0 || b.abs().compareTo(limit)>0)
                    return "UNSAFE_NUMBER "+detail+" Use strings for exact values.";
                if(a.compareTo(b)==0)continue;
            }else if(actual.equals(expected))continue;
            return "VALUE_MISMATCH "+detail;
        }
        return results.isEmpty()?"NO_CHECKS":null;
    }

    private Object scalar(Object value){
        if(value instanceof String || value instanceof Boolean || value instanceof Number)return value;
        throw new IllegalArgumentException("EXPECTED_SCALAR");
    }

    public static ItemStack item(String id,int count){
        return new ItemStack(BuiltInRegistries.ITEM.getOptional(ResourceLocation.parse(id)).orElseThrow(),count);
    }
    public static InteractionResult use(ServerPlayer p){
        return p.gameMode.useItem(p,p.serverLevel(),p.getMainHandItem(),InteractionHand.MAIN_HAND);
    }
    public static InteractionResult useOn(ServerPlayer p,BlockPos pos,Direction face){
        var hit=new BlockHitResult(Vec3.atCenterOf(pos).relative(face,0.5),face,pos,false);
        return p.gameMode.useItemOn(p,p.serverLevel(),p.getMainHandItem(),InteractionHand.MAIN_HAND,hit);
    }
    public static boolean destroy(ServerPlayer p,BlockPos pos){
        return p.gameMode.destroyBlock(pos);
    }
    public static Map<String,Integer> drops(ServerLevel level,BlockPos pos){
        Map<String,Integer> counts=new TreeMap<>();
        for(var e:level.getEntitiesOfClass(ItemEntity.class,new AABB(pos).inflate(2))){
            var stack=e.getItem();
            counts.merge(BuiltInRegistries.ITEM.getKey(stack.getItem()).toString(),stack.getCount(),Integer::sum);
        }
        return counts;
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
