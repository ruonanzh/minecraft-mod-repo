package dev.gameragent.checks;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.mojang.logging.LogUtils;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import net.minecraft.SharedConstants;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Screenshot;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.server.IntegratedServer;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.Difficulty;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.*;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.levelgen.WorldOptions;
import net.minecraft.world.level.levelgen.presets.WorldPresets;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.fml.ModList;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.client.event.RenderFrameEvent;
import net.neoforged.neoforge.client.event.InputEvent;
import net.neoforged.neoforge.client.event.MovementInputUpdateEvent;
import net.neoforged.neoforge.common.NeoForge;
import net.minecraft.world.item.Items;
import net.minecraft.world.InteractionResult;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.client.event.ClientChatReceivedEvent;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent.RightClickBlock;

@Mod(value="pi_coordinate_check", dist=Dist.CLIENT)
public final class CoordinateCheck {
    private static final BlockPos SITE = new BlockPos(8,81,8), BASE = SITE.below();
    private static final Vec3 FEET = new Vec3(10.05,80,11.40);
    private static final String[] STAGES = {"other","stone","offhand","spectator","use"};
    record Plan(String runId, String jar, String sha256, String control, String mod, String trigger) {}
    record Sample(String block, String main, String off, int mainCount, int offCount, boolean spectator) {}
    record Event(UUID actor, List<Integer> target, InteractionHand hand, Sample state, boolean accepted) {}
    record Message(UUID recipient, String text) {}
    private final List<Event> events = new java.util.concurrent.CopyOnWriteArrayList<>();
    private final List<Message> messages = new ArrayList<>();
    private final Path dir, evidence;
    private final Plan plan;
    private final String worldId;
    private final Gson gson = new GsonBuilder().setPrettyPrinting().create();
    private final long start = System.nanoTime();
    private final Map<String,Object> report = new LinkedHashMap<>();
    private final List<Map<String,Object>> frames = new ArrayList<>();
    private long since, titleAt, clickedAt;
    private boolean busy, finished;
    private int stage;
    private String phase="title";
    private IntegratedServer server;
    private UUID playerId;
    private CompletableFuture<Boolean> setup;
    private CompletableFuture<Sample> remote;
    private Sample serverView, before, clientBefore;
    private BlockHitResult hit;
    private int eventStart, messageStart;

    public CoordinateCheck() throws IOException {
        dir = Path.of("").toRealPath();
        plan = gson.fromJson(Files.readString(dir.resolve("scenario.json")),Plan.class);
        require(dir.getFileName().toString().equals(plan.runId()),"WRONG_RUN_ID");
        evidence=Files.createDirectory(dir.resolve("evidence"));
        worldId="Station-"+plan.runId().substring(plan.runId().length()-8);
        report.put("runId",plan.runId());
        report.put("world",worldId);
        report.put("control",plan.control());
        report.put("frames",frames);
        report.put("events",events);
        report.put("messages",messages);
        NeoForge.EVENT_BUS.addListener(this::frame);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,true,this::onBlock);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,this::onChat);
        NeoForge.EVENT_BUS.addListener(this::ignoreMouse);
        NeoForge.EVENT_BUS.addListener(this::ignoreWheel);
        NeoForge.EVENT_BUS.addListener(this::ignoreManualUse);
        NeoForge.EVENT_BUS.addListener(this::ignoreMovement);
    }

    private static List<Integer> coords(BlockPos p) {
        return List.of(p.getX(),p.getY(),p.getZ());
    }

    private void onBlock(RightClickBlock e) {
        if(e.getEntity() instanceof ServerPlayer p) {
            events.add(new Event(p.getUUID(),coords(e.getPos()),e.getHand(),sample(p.level(),p),
                    e.isCanceled() && e.getCancellationResult()==InteractionResult.SUCCESS));
        }
    }

    private void onChat(ClientChatReceivedEvent.System e) {
        var player=Minecraft.getInstance().player;
        String text=e.getMessage().getString();
        if(player!=null && text.startsWith("Station "))
            messages.add(new Message(player.getUUID(),text));
    }
    private boolean testing() {
        return !finished && Minecraft.getInstance().level!=null && Minecraft.getInstance().screen==null;
    }
    private void ignoreMouse(InputEvent.MouseButton.Pre event){
        if(testing())event.setCanceled(true);
    }
    private void ignoreWheel(InputEvent.MouseScrollingEvent event){
        if(testing())event.setCanceled(true);
    }
    private void ignoreManualUse(InputEvent.InteractionKeyMappingTriggered event){
        if(testing()){event.setSwingHand(false);event.setCanceled(true);}
    }
    private void ignoreMovement(MovementInputUpdateEvent event){
        if(!testing())return;
        var keys=event.getInput();
        keys.up=keys.down=keys.left=keys.right=keys.jumping=keys.shiftKeyDown=false;
        keys.leftImpulse=keys.forwardImpulse=0;
    }
    private static void require(boolean ok,String reason){ if(!ok) throw new IllegalStateException(reason); }
    private long ms(){return (System.nanoTime()-start)/1_000_000L;}
    private static String sha(Path p) throws Exception{
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(p)));
    }
    private void enter(String next){
        phase=next;since=ms();remote=null;serverView=null;
        LogUtils.getLogger().info("[Station check] {} {} at {} ms",plan.runId(),next,since);
    }
    private void open(Minecraft mc,TitleScreen title) throws Exception{
        require(mc.level==null && mc.gameDirectory.toPath().toRealPath().equals(dir),"GAME_DIRECTORY");
        var storage=mc.getLevelSource();
        require(storage.getBaseDir().toRealPath().equals(dir.resolve("saves")) && !storage.levelExists(worldId)
                && storage.isNewLevelIdAcceptable(worldId),"SAVE_NOT_FRESH");
        var mods=ModList.get();
        require(mods.isLoaded(plan.mod()),"MOD_MISSING");
        Path jar=mods.getModFileById(plan.mod()).getFile().getFilePath().toRealPath();
        String digest=sha(jar);
        require(jar.equals(dir.resolve("mods").resolve(plan.jar())) && digest.equals(plan.sha256()),"JAR_MISMATCH");
        report.put("sha256",digest);
        report.put("loadedFrom",jar.toString());
        report.put("minecraft",SharedConstants.getCurrentVersion().getName());
        report.put("neoforge",mods.getModContainerById("neoforge").orElseThrow().getModInfo().getVersion().toString());
        report.put("version",mods.getModContainerById(plan.mod()).orElseThrow().getModInfo().getVersion().toString());
        mc.options.pauseOnLostFocus=false;
        mc.options.setCameraType(CameraType.FIRST_PERSON);
        mc.options.hideGui=false;
        var rules=new GameRules();
        rules.getRule(GameRules.RULE_DOMOBSPAWNING).set(false,null);
        rules.getRule(GameRules.RULE_DAYLIGHT).set(false,null);
        rules.getRule(GameRules.RULE_WEATHER_CYCLE).set(false,null);
        rules.getRule(GameRules.RULE_ANNOUNCE_ADVANCEMENTS).set(false,null);
        rules.getRule(GameRules.RULE_DO_TRADER_SPAWNING).set(false,null);
        var settings=new LevelSettings(worldId,GameType.CREATIVE,false,Difficulty.PEACEFUL,
                true,rules,WorldDataConfiguration.DEFAULT);
        enter("joining");
        mc.createWorldOpenFlows().createFreshLevel(worldId,settings,new WorldOptions(314159L,false,false),
             registries->registries.registryOrThrow(Registries.WORLD_PRESET).getOrThrow(WorldPresets.FLAT).createWorldDimensions(),title);
    }
    private boolean room(){
        var level=server.overworld();
        var player=Objects.requireNonNull(server.getPlayerList().getPlayer(playerId));
        require(player.isCreative() && level.getBlockState(SITE).isAir(),"TEST_SITE");
        level.setDayTime(6000);
        for(int dx=-6;dx<=6;dx++) for(int dz=-6;dz<=6;dz++)
            level.setBlockAndUpdate(SITE.offset(dx,-2,dz),Blocks.POLISHED_ANDESITE.defaultBlockState());
        level.setBlockAndUpdate(BASE,Blocks.CHISELED_SANDSTONE.defaultBlockState());
        level.setDefaultSpawnPos(new BlockPos(10,80,11),150);
        player.teleportTo(level,FEET.x,FEET.y,FEET.z,152,2);
        return true;
    }

    private static Sample sample(Level level,Player player) {
        ItemStack main=player.getMainHandItem(),off=player.getOffhandItem();
        return new Sample(BuiltInRegistries.BLOCK.getKey(level.getBlockState(SITE).getBlock()).toString(),
            BuiltInRegistries.ITEM.getKey(main.getItem()).toString(),
            BuiltInRegistries.ITEM.getKey(off.getItem()).toString(),main.getCount(),off.getCount(),player.isSpectator());
    }

    private InteractionHand hand(){
        return stage==2?InteractionHand.OFF_HAND:InteractionHand.MAIN_HAND;
    }

    private void prepare(){
        enter(STAGES[stage]);
        hit=null;
        setup=server.submit(()->{
            var player=Objects.requireNonNull(server.getPlayerList().getPlayer(playerId));
            player.setGameMode(stage==3?GameType.SPECTATOR:GameType.CREATIVE);
            var item=plan.trigger().equals("minecraft:paper")!=(stage==0)?Items.PAPER:Items.FEATHER;
            player.setItemInHand(InteractionHand.MAIN_HAND,ItemStack.EMPTY);
            player.setItemInHand(InteractionHand.OFF_HAND,ItemStack.EMPTY);
            player.setItemInHand(hand(),new ItemStack(item,3));
            player.inventoryMenu.broadcastChanges();
            server.overworld().setBlockAndUpdate(SITE,(stage==1?Blocks.STONE:Blocks.GOLD_BLOCK).defaultBlockState());
            return true;
        });
    }
    private void aim(Minecraft mc) {
        Vec3 target=Vec3.atCenterOf(SITE);
        Vec3 delta=target.subtract(mc.player.getEyePosition());
        float yaw=(float)Math.toDegrees(Math.atan2(-delta.x,delta.z));
        float pitch=(float)Math.toDegrees(Math.atan2(-delta.y,delta.horizontalDistance()));
        mc.player.setYRot(yaw);
        mc.player.setXRot(pitch);
        mc.player.setYHeadRot(yaw);
    }
    private Map<String,Object> picture(Minecraft mc,String name) throws Exception{
        Path png=evidence.resolve(name+".png");
        try(var pixels=Screenshot.takeScreenshot(mc.getMainRenderTarget())){pixels.writeToFile(png);}
        var out=new LinkedHashMap<String,Object>();
        out.put("png",name+".png");out.put("pngSha256",sha(png));
        return out;
    }
    private void captureAndUse(Minecraft mc) throws Exception{
        if(!setup.isDone() || !setup.join())return;
        aim(mc);
        if(hit==null ? ms()-since<1200 : ms()-clickedAt<1600)return;
        if(remote==null){
            remote=server.submit(()->sample(server.overworld(),server.getPlayerList().getPlayer(playerId)));
            return;
        }
        if(!remote.isDone())return;
        serverView=remote.join();
        remote=null;
        Sample local=sample(mc.level,mc.player);
        if(hit==null){
            if(!serverView.equals(local))return;
            mc.gameRenderer.pick(1.0f);
            require(mc.hitResult instanceof BlockHitResult && mc.hitResult.getType()==HitResult.Type.BLOCK,"NO_CROSSHAIR_HIT");
            hit=(BlockHitResult)mc.hitResult;
            require(hit.getBlockPos().equals(SITE),"CROSSHAIR_TARGET");
            before=serverView;
            clientBefore=local;
            clickedAt=ms();
            mc.gameMode.useItemOn(mc.player,hand(),hit);
            return;
        }
        var data=picture(mc,STAGES[stage]);
        data.put("stage",STAGES[stage]);
        data.put("target",coords(hit.getBlockPos()));
        data.put("hand",hand());
        data.put("before",before);
        data.put("clientBefore",clientBefore);
        data.put("after",serverView);
        data.put("client",local);
        data.put("waitMs",ms()-clickedAt);
        data.put("events",List.copyOf(events.subList(eventStart,events.size())));
        data.put("messages",List.copyOf(messages.subList(messageStart,messages.size())));
        eventStart=events.size();
        messageStart=messages.size();
        frames.add(data);
        if(++stage==STAGES.length)complete(mc,"PASS",null);
        else prepare();
    }
    private void frame(RenderFrameEvent.Post event) {
        if(busy||finished)return;
        busy=true;
        Minecraft mc=Minecraft.getInstance();
        try{
            long elapsed=ms()-since;
            if(elapsed>(phase.equals("joining")?105000:phase.equals("title")?65000:20000))
                throw new IllegalStateException("TIMEOUT_"+phase);
            if(mc.getOverlay()!=null)return;
            if(phase.equals("title")){
                if(mc.screen instanceof TitleScreen title){
                    if(titleAt==0)titleAt=ms();
                    if(ms()-titleAt>1500)open(mc,title);
                }
                return;
            }
            if(mc.screen instanceof PauseScreen){mc.setScreen(null);return;}
            if(mc.screen!=null||mc.level==null||mc.player==null||mc.gameMode==null)return;
            if(mc.mouseHandler.isMouseGrabbed())mc.mouseHandler.releaseMouse();
            if(phase.equals("joining")){
                server=mc.getSingleplayerServer();
                require(server!=null && server.getWorldData().getLevelName().equals(worldId),"NOT_TEST_WORLD");
                playerId=mc.player.getUUID();
                report.put("entered",true);
                setup=server.submit(this::room);
                enter("preparing-room");return;
            }
            if(phase.equals("preparing-room")){
                if(!setup.isDone()||!setup.join()||!mc.player.position().closerThan(FEET,0.15)
                   ||!mc.level.getBlockState(BASE).is(Blocks.CHISELED_SANDSTONE))return;
                report.put("actor",playerId);
                prepare();return;
            }

            captureAndUse(mc);
        }catch(Exception e){
            LogUtils.getLogger().error("[Station check] Step failed: "+phase,e);
            report.put("screen",mc.screen==null?"none":mc.screen.getClass().getSimpleName());
            if(mc.player!=null)report.put("lastPlayer",mc.player.position().toString());
            if(mc.level!=null&&mc.player!=null){
                report.put("support",mc.level.getBlockState(BASE).toString());
                if(mc.level.getBlockState(BASE).is(Blocks.CHISELED_SANDSTONE))
                    report.put("lastClient",sample(mc.level,mc.player));
            }
            if(serverView!=null)report.put("lastServer",serverView);
            try{report.put("failureImage",picture(mc,"failure"));}catch(Exception ignored){}
            complete(mc,"FAIL",e.getMessage()==null?e.toString():e.getMessage());
        }finally{busy=false;}
    }
    private void complete(Minecraft mc,String state,String reason) {
        finished=true;
        report.put("phase",phase);report.put("status",state);report.put("durationMs",ms());
        if(reason!=null)report.put("reason",reason);
        try{
            Files.writeString(dir.resolve("report.tmp"),gson.toJson(report));
            Files.move(dir.resolve("report.tmp"),dir.resolve("report.json"),StandardCopyOption.ATOMIC_MOVE);
            LogUtils.getLogger().info("[Station check] {} {} frames={}",plan.runId(),state,frames.size());
        }catch(Exception ex){LogUtils.getLogger().error("[Station check] report failed",ex);}
        finally{mc.stop();}
    }
}
