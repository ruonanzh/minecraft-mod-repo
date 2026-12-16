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
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.Difficulty;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.inventory.*;
import net.neoforged.neoforge.client.event.RenderHandEvent;
import net.minecraft.world.level.*;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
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

@Mod(value="pi_world_check", dist=Dist.CLIENT)
public final class WorldCheck {
    private final ResourceLocation ID, recipe;
    private static final BlockPos LAMP = new BlockPos(8,81,8), BASE = LAMP.below(), AIR = LAMP.south();
    private static final Vec3 EYE_TARGET = Vec3.atCenterOf(LAMP);
    private static final Vec3 FEET = new Vec3(10.05,80,11.40);
    private static final String[] STAGES = {"00-empty","01-placed-off","02-on","03-off","04-on","05-off","06-save-on","07-reopened-on"};
    record Plan(String runId, String jar, String sha256, String control, String mod, String block, String recipe, String metal, int light) {}
    record Sample(String id, boolean lit, int emission, int source, int adjacent,
                  int sky, int adjacentSky, boolean air, String held) {}
    private final Path dir, evidence;
    private final Plan plan;
    private final String worldId;
    private final Gson gson = new GsonBuilder().setPrettyPrinting().create();
    private final long start = System.nanoTime();
    private final Map<String,Object> report = new LinkedHashMap<>();
    private final List<Map<String,Object>> frames = new ArrayList<>(), actions = new ArrayList<>();
    private long since, settled, surveyAt, stableFrom, titleAt;
    private boolean busy, finished, renderedHand;
    private Map<String,Object> craft;
    private int stage;
    private String phase="title";
    private IntegratedServer server;
    private UUID playerId;
    private CompletableFuture<Boolean> setup;
    private CompletableFuture<Sample> remote;
    private Sample serverView, local;
    private Block block;

    public WorldCheck() throws IOException {
        dir = Path.of("").toRealPath();
        plan = gson.fromJson(Files.readString(dir.resolve("scenario.json")),Plan.class);
        require(dir.getFileName().toString().equals(plan.runId()),"WRONG_RUN_ID");
        ID = ResourceLocation.parse(plan.block());
        recipe = ResourceLocation.parse(plan.recipe());
        evidence=Files.createDirectory(dir.resolve("evidence"));
        worldId="Lamp-"+plan.runId().substring(plan.runId().length()-8);
        report.put("runId",plan.runId());
        report.put("world",worldId);
        report.put("control",plan.control());
        report.put("lamp",List.of(8,81,8));
        report.put("sampleAir",List.of(8,81,9));
        report.put("actions",actions);
        report.put("frames",frames);
        NeoForge.EVENT_BUS.addListener(this::frame);
        NeoForge.EVENT_BUS.addListener(this::hand);
        // This probe is loaded only in a dedicated, disposable test client.
        NeoForge.EVENT_BUS.addListener(this::ignoreMouse);
        NeoForge.EVENT_BUS.addListener(this::ignoreWheel);
        NeoForge.EVENT_BUS.addListener(this::ignoreManualUse);
        NeoForge.EVENT_BUS.addListener(this::ignoreMovement);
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
        phase=next;since=ms();settled=0;stableFrom=0;surveyAt=0;remote=null;serverView=null;
        LogUtils.getLogger().info("[Lamp check] {} {} at {} ms",plan.runId(),next,since);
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
        block=BuiltInRegistries.BLOCK.get(ID);
        require(block!=Blocks.AIR && BuiltInRegistries.ITEM.get(ID)==block.asItem(),"REGISTRATION");
        mc.options.pauseOnLostFocus=false;
        mc.options.setCameraType(CameraType.FIRST_PERSON);
        mc.options.hideGui=true;
        var rules=new GameRules();
        rules.getRule(GameRules.RULE_DOMOBSPAWNING).set(false,null);
        rules.getRule(GameRules.RULE_DAYLIGHT).set(false,null);
        rules.getRule(GameRules.RULE_WEATHER_CYCLE).set(false,null);
        rules.getRule(GameRules.RULE_ANNOUNCE_ADVANCEMENTS).set(false,null);
        rules.getRule(GameRules.RULE_DO_TRADER_SPAWNING).set(false,null);
        var settings=new LevelSettings(worldId,GameType.SURVIVAL,false,Difficulty.PEACEFUL,
                true,rules,WorldDataConfiguration.DEFAULT);
        enter("joining");
        mc.createWorldOpenFlows().createFreshLevel(worldId,settings,new WorldOptions(314159L,false,false),
             registries->registries.registryOrThrow(Registries.WORLD_PRESET).getOrThrow(WorldPresets.FLAT).createWorldDimensions(),title);
    }

    // Only the isolated fixture is built directly. The test target must begin as air.
    private boolean room(){
        var level=server.overworld();
        require(level.getLevelData().getSpawnPos()!=null,"LEVEL_UNAVAILABLE");
        var player=Objects.requireNonNull(server.getPlayerList().getPlayer(playerId));
        require(player.gameMode.getGameModeForPlayer()==GameType.SURVIVAL && player.getInventory().isEmpty() && level.getBlockState(LAMP).isAir(),"TEST_SITE");
        require(server.getRecipeManager().byKey(recipe).isPresent(),"MISSING_RECIPE");
        level.setDayTime(18000);
        level.setWeatherParameters(6000,0,false,false);
        for(int dx=-6;dx<=6;dx++) for(int dz=-6;dz<=6;dz++) for(int dy=-2;dy<=4;dy++){
            var p=LAMP.offset(dx,dy,dz);
            boolean wall=Math.abs(dx)==6 || Math.abs(dz)==6;
            Block material=null;
            if(dy==-2) material=(Math.abs(dx)>3 || Math.abs(dz)>3) ? Blocks.DARK_OAK_PLANKS :
                ((Math.abs(dx)==2 || Math.abs(dz)==2) ? Blocks.POLISHED_TUFF : Blocks.POLISHED_ANDESITE);
            else if(dy==4) material=Blocks.DARK_OAK_PLANKS;
            else if(wall) material=(dy==-1||dy==3)?Blocks.SPRUCE_PLANKS:Blocks.STONE_BRICKS;
            if(material!=null) level.setBlock(p,material.defaultBlockState(),Block.UPDATE_CLIENTS);
        }
        for(int x : new int[]{-5,-2,2,5})for(int y=-1;y<=3;y++){
            level.setBlockAndUpdate(LAMP.offset(x,y,-5),(y==-1?Blocks.CHISELED_STONE_BRICKS:Blocks.STRIPPED_SPRUCE_LOG).defaultBlockState());
        }
        for(int x=-4;x<=4;x++)for(int y=-1;y<=3;y++){
            if(Math.abs(x)==2)continue;
            Block b=Math.abs(x)>=3 ? Blocks.BOOKSHELF : (y==0 && x==0?Blocks.CHISELED_TUFF:Blocks.CYAN_TERRACOTTA);
            if(y==3||y==-1)b=Blocks.DARK_OAK_PLANKS;
            level.setBlockAndUpdate(LAMP.offset(x,y,-5),b.defaultBlockState());
        }
        for(int side : new int[]{-1,1}){
            for(int y=-1;y<=3;y++) for(int z=-4;z<5;z+=4){
                level.setBlockAndUpdate(LAMP.offset(5*side,y,z),Blocks.STRIPPED_SPRUCE_LOG.defaultBlockState());
            }
            var sconce=LAMP.offset(side*4,0,-4);
            level.setBlockAndUpdate(sconce,Blocks.CHISELED_STONE_BRICKS.defaultBlockState());
            level.setBlockAndUpdate(sconce.above(),Blocks.REDSTONE_TORCH.defaultBlockState());
            var plant=LAMP.offset(side*2,-1,-2);
            level.setBlockAndUpdate(plant,Blocks.OXIDIZED_CUT_COPPER.defaultBlockState());
            level.setBlockAndUpdate(plant.above(),(side<0?Blocks.POTTED_FERN:Blocks.POTTED_POPPY).defaultBlockState());
        }
        level.setBlockAndUpdate(BASE,Blocks.CHISELED_SANDSTONE.defaultBlockState());
        require(level.getBlockState(LAMP).isAir() && level.getBlockState(AIR).isAir(),"NOT_EMPTY");
        level.setDefaultSpawnPos(new BlockPos(10,80,11),150);
        player.teleportTo(level,FEET.x,FEET.y,FEET.z,152,2);
        craft = new LinkedHashMap<>();
        craft.put("mode", player.gameMode.getGameModeForPlayer().getName());
        boolean copper = plan.metal().equals("minecraft:copper_ingot");
        attempt(player, copper ? Items.IRON_INGOT : Items.COPPER_INGOT, false);
        attempt(player, copper ? Items.COPPER_INGOT : Items.IRON_INGOT, true);
        return true;
    }

    private void hand(RenderHandEvent event) {
        if (stage==0 && event.getHand()==InteractionHand.MAIN_HAND && block!=null)
            renderedHand=event.getItemStack().is(block.asItem());
    }

    private static String describe(ItemStack stack) {
        return stack.isEmpty() ? "-" : BuiltInRegistries.ITEM.getKey(stack.getItem())+"*"+stack.getCount();
    }

    // Exercise the server's result slot, including ResultSlot.onTake and recipe remainders.
    private void attempt(ServerPlayer player, net.minecraft.world.item.Item metal, boolean valid) {
        var level=player.serverLevel();
        var table=LAMP.offset(3,-1,3);
        level.setBlockAndUpdate(table,Blocks.CRAFTING_TABLE.defaultBlockState());
        var menu=new CraftingMenu(1,player.getInventory(),ContainerLevelAccess.create(level,table));
        require(menu.stillValid(player),"TABLE_RANGE");
        var ingredients=Map.of(2,metal,4,Items.GLASS,5,Items.TORCH,6,Items.GLASS,8,Items.REDSTONE);
        ingredients.forEach((index,item)->{
            menu.setCarried(new ItemStack(item));
            menu.clicked(index,0,ClickType.PICKUP,player);
            require(menu.getCarried().isEmpty(),"GRID_INPUT");
        });
        var grid=menu.slots.subList(1,10);
        craft.put(valid?"positive":"negative",grid.stream().map(s->describe(s.getItem())).toList());
        var result=menu.getSlot(0);
        if(!valid){
            craft.put("rejected",describe(result.getItem()));
            require(!result.hasItem(),"OLD_RECIPE_ACCEPTED");
            // Discard only the isolated negative control's ingredients.
            for(var slot:grid)slot.set(ItemStack.EMPTY);
            return;
        }
        var used=((ResultContainer)result.container).getRecipeUsed();
        require(used!=null && used.id().equals(recipe),"WRONG_RECIPE");
        craft.put("recipe",used.id().toString());
        menu.clicked(0,0,ClickType.PICKUP,player);
        var output=menu.getCarried();
        craft.put("output",describe(output));
        require(output.is(block.asItem()) && output.getCount()==1,"CRAFT_OUTPUT");
        require(grid.stream().noneMatch(Slot::hasItem) && !result.hasItem() && player.getInventory().isEmpty(),"CRAFT_CONSUMPTION");
        craft.put("remaining",grid.stream().filter(Slot::hasItem).count());
        menu.setCarried(ItemStack.EMPTY);
        require(player.getInventory().add(output),"INVENTORY_FULL");
        player.inventoryMenu.broadcastChanges();
        level.setBlockAndUpdate(table,Blocks.AIR.defaultBlockState());
    }

    private static Sample sample(Level level,Player player) {
        var state=level.getBlockState(LAMP);
        require(level.getBlockState(BASE).is(Blocks.CHISELED_SANDSTONE),"PEDESTAL_MISSING");
        boolean lit=state.hasProperty(BlockStateProperties.LIT) && state.getValue(BlockStateProperties.LIT);
        return new Sample(BuiltInRegistries.BLOCK.getKey(state.getBlock()).toString(),lit,state.getLightEmission(level,LAMP),
            level.getBrightness(LightLayer.BLOCK,LAMP),level.getBrightness(LightLayer.BLOCK,AIR),
            level.getBrightness(LightLayer.SKY,LAMP),level.getBrightness(LightLayer.SKY,AIR),
            level.getBlockState(AIR).isAir(),BuiltInRegistries.ITEM.getKey(player.getMainHandItem().getItem()).toString());
    }
    private boolean measure(Minecraft mc) {
        if(remote==null){
            remote=server.submit(()->sample(server.overworld(),Objects.requireNonNull(server.getPlayerList().getPlayer(playerId))));
            return false;
        }
        if(!remote.isDone())return false;
        serverView=remote.join();
        remote=null;
        local=sample(mc.level,mc.player);
        return true;
    }
    private void aim(Minecraft mc,boolean placing) {
        Vec3 target=placing ? Vec3.atCenterOf(BASE).add(0,0.5,0) : EYE_TARGET;
        Vec3 delta=target.subtract(mc.player.getEyePosition());
        float yaw=(float)Math.toDegrees(Math.atan2(-delta.x,delta.z));
        float pitch=(float)Math.toDegrees(Math.atan2(-delta.y,delta.horizontalDistance()));
        mc.player.setYRot(yaw);
        mc.player.setXRot(pitch);
        mc.player.setYHeadRot(yaw);
    }
    private void click(Minecraft mc,boolean place) {
        mc.gameRenderer.pick(1.0f);
        require(mc.hitResult instanceof BlockHitResult && mc.hitResult.getType()==HitResult.Type.BLOCK,"NO_CROSSHAIR_HIT");
        var hit=(BlockHitResult)mc.hitResult;
        require(hit.getBlockPos().equals(place?BASE:LAMP),"CROSSHAIR_TARGET");
        require(!place || hit.getDirection()==Direction.UP,"NOT_SUPPORT_TOP");
        require(mc.player.getMainHandItem().isEmpty()!=place && !mc.player.isShiftKeyDown(),"HAND");
        var result=mc.gameMode.useItemOn(mc.player,InteractionHand.MAIN_HAND,hit);
        actions.add(Map.of("kind",place?"place":"right-click","atMs",ms(),"block",List.of(hit.getBlockPos().getX(),
                hit.getBlockPos().getY(),hit.getBlockPos().getZ()),"face",hit.getDirection().getName(),
                "held",local.held(),"result",result.toString(),"consumed",result.consumesAction()));
        require(result.consumesAction(),"INTERACTION_REJECTED");
    }
    private Map<String,Object> picture(Minecraft mc,String name) throws Exception{
        Path png=evidence.resolve(name+".png");
        try(var pixels=Screenshot.takeScreenshot(mc.getMainRenderTarget())){pixels.writeToFile(png);}
        var out=ShotMetrics.read(png);
        out.put("png",name+".png");out.put("pngSha256",sha(png));
        return out;
    }
    private void captureAndUse(Minecraft mc) throws Exception{
        if(!mc.player.position().closerThan(FEET,0.15)) {settled=0;return;}
        boolean empty=stage==0,lit=stage==2 || stage==4 || stage>=6;
        aim(mc,empty);
        if(ms()<surveyAt || !measure(mc))return;
        surveyAt=ms()+80;
        String id=empty?"minecraft:air":ID.toString();
        String hand=empty?ID.toString():"minecraft:air";
        Sample expected=new Sample(id,lit,lit?plan.light():0,lit?plan.light():0,lit?plan.light()-1:0,0,0,true,hand);
        if(!local.equals(expected)||!serverView.equals(expected)){
            settled=0;stableFrom=0;return;
        }
        if(settled++==0)stableFrom=ms();
        if(settled<4 || ms()-stableFrom < (stage==0?2600:1500))return;
        var camera=mc.gameRenderer.getMainCamera();
        if(!camera.getPosition().closerThan(mc.player.getEyePosition(),0.01)
           || Math.abs(camera.getYRot()-mc.player.getYRot())>0.005
           || Math.abs(camera.getXRot()-mc.player.getXRot())>0.005){
            settled=0;stableFrom=0;return;
        }
        if(empty && (!renderedHand || mc.options.hideGui))return;
        var model=empty ? mc.getItemRenderer().getModel(mc.player.getMainHandItem(),mc.level,mc.player,0)
                        : mc.getBlockRenderer().getBlockModel(mc.level.getBlockState(LAMP));
        require(model!=mc.getModelManager().getMissingModel(),"MISSING_MODEL");
        var data=picture(mc,STAGES[stage]);
        data.put("view",empty?"hand":lit?"on":"off");
        var sprites=model.getQuads(empty?null:mc.level.getBlockState(LAMP),null,
            net.minecraft.util.RandomSource.create(42L)).stream()
            .map(q->q.getSprite().contents().name().toString()).distinct().sorted().toList();
        data.put("sprites",sprites);
        data.put("stage",STAGES[stage]);
        data.put("client",local);data.put("server",serverView);
        data.put("ms",ms());data.put("stableMs",ms()-stableFrom);data.put("stableReads",settled);
        var cam=mc.gameRenderer.getMainCamera();
        data.put("camera",List.of(cam.getPosition().x,cam.getPosition().y,cam.getPosition().z,cam.getYRot(),cam.getXRot()));
        frames.add(data);
        require(((Integer)data.get("magentaPixels"))<200,"MISSING_TEXTURE");
        LogUtils.getLogger().info("[Lamp check] {} {}",STAGES[stage],local);
        if(stage==7){complete(mc,"PASS",null);return;}
        if(stage==6){
            stage++;
            enter("saving");
            mc.level.disconnect();
            mc.disconnect();
            mc.setScreen(new TitleScreen());
            return;
        }
        if(empty)mc.options.hideGui=true;
        if(stage==1 && plan.control().equals("skip-first-toggle")) {
            actions.add(Map.of("kind","skipped","atMs",ms()));
        } else click(mc,empty);
        stage++;
        enter(empty?"await-placement":STAGES[stage]);
    }

    private void frame(RenderFrameEvent.Post event) {
        if(busy||finished)return;
        busy=true;
        Minecraft mc=Minecraft.getInstance();
        try{
            long elapsed=ms()-since;
            if(elapsed>((phase.equals("joining") || phase.equals("rejoining"))?105000:phase.equals("title")?65000:20000))
                throw new IllegalStateException("TIMEOUT_"+phase);
            if(mc.getOverlay()!=null)return;
            if(phase.equals("title")){
                if(mc.screen instanceof TitleScreen title){
                    if(titleAt==0)titleAt=ms();
                    if(ms()-titleAt>1500)open(mc,title);
                }
                return;
            }
            if(phase.equals("saving")){
                if(!(mc.screen instanceof TitleScreen) || !server.isStopped())return;
                require(mc.getLevelSource().levelExists(worldId),"SAVE_MISSING");
                enter("rejoining");
                mc.createWorldOpenFlows().openWorld(worldId,()->mc.setScreen(new TitleScreen()));
                return;
            }
            if(mc.screen instanceof PauseScreen){mc.setScreen(null);return;}
            if(mc.screen!=null||mc.level==null||mc.player==null||mc.gameMode==null)return;
            if(mc.mouseHandler.isMouseGrabbed())mc.mouseHandler.releaseMouse();
            if(phase.equals("rejoining")){
                var fresh=mc.getSingleplayerServer();
                require(fresh!=null && fresh!=server && fresh.getWorldData().getLevelName().equals(worldId)
                    && playerId.equals(mc.player.getUUID()),"REOPEN");
                server=fresh;
                report.put("reopened",fresh.getWorldData().getLevelName());
                mc.options.hideGui=true;
                enter(STAGES[stage]);return;
            }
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
                report.put("recipeLoaded",true);
                report.put("recipeId",recipe.toString());
                report.put("craft",craft);
                require(mc.gameMode.getPlayerMode()==GameType.SURVIVAL,"SURVIVAL_REQUIRED");
                mc.player.getInventory().selected=0;
                mc.options.hideGui=false;
                enter(STAGES[0]);return;
            }
            if(phase.equals("await-placement")){
                aim(mc,false);
                if(!measure(mc)||!local.id().equals(ID.toString())||!serverView.id().equals(ID.toString()))return;
                if(!mc.player.getMainHandItem().isEmpty())return;
                enter(STAGES[1]);return;
            }
            captureAndUse(mc);
        }catch(Exception e){
            LogUtils.getLogger().error("[Lamp check] Step failed: "+phase,e);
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
            LogUtils.getLogger().info("[Lamp check] {} {} frames={}",plan.runId(),state,frames.size());
        }catch(Exception ex){LogUtils.getLogger().error("[Lamp check] report failed",ex);}
        finally{mc.stop();}
    }
}
