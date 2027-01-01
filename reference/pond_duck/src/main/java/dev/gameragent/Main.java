package dev.gameragent;

import net.minecraft.core.registries.Registries;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.AnimationState;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.entity.PathfinderMob;
import net.minecraft.world.entity.ai.attributes.Attributes;
import net.minecraft.world.entity.ai.goal.FloatGoal;
import net.minecraft.world.entity.ai.goal.RandomStrollGoal;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.Item;
import net.minecraft.world.level.Level;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.common.DeferredSpawnEggItem;
import net.neoforged.neoforge.event.BuildCreativeModeTabContentsEvent;
import net.neoforged.neoforge.event.entity.EntityAttributeCreationEvent;
import net.neoforged.neoforge.registries.DeferredHolder;
import net.neoforged.neoforge.registries.DeferredItem;
import net.neoforged.neoforge.registries.DeferredRegister;

@Mod(Main.ID)
public final class Main {
    static final String ID = "pond_duck";
    private static final DeferredRegister<EntityType<?>> ENTITIES = DeferredRegister.create(Registries.ENTITY_TYPE, ID);
    static final DeferredHolder<EntityType<?>, EntityType<Duck>> DUCK = ENTITIES.register("duck",
            key -> EntityType.Builder.of(Duck::new, MobCategory.CREATURE)
                    .sized(0.62F, 0.94F).eyeHeight(0.78F).build(key.toString()));
    private static final DeferredRegister.Items ITEMS = DeferredRegister.createItems(ID);
    private static final DeferredItem<DeferredSpawnEggItem> EGG = ITEMS.register("duck_spawn_egg",
            () -> new DeferredSpawnEggItem(DUCK, 0x107969, 0xFFD052, new Item.Properties()));

    public Main(IEventBus bus) {
        ENTITIES.register(bus);
        ITEMS.register(bus);
        bus.addListener(Main::attributes);
        bus.addListener(Main::addToTab);
    }

    private static void addToTab(BuildCreativeModeTabContentsEvent event) {
        if (event.getTabKey().equals(CreativeModeTabs.SPAWN_EGGS)) event.accept(EGG.get());
    }

    private static void attributes(EntityAttributeCreationEvent event) {
        event.put(DUCK.get(), Mob.createMobAttributes()
                .add(Attributes.MAX_HEALTH, 8).add(Attributes.MOVEMENT_SPEED, 0.16).build());
    }

    public static final class Duck extends PathfinderMob {
        private static final byte DIP = 100;
        final AnimationState idle = new AnimationState();
        final AnimationState dip = new AnimationState();
        private int dipEnds;

        Duck(EntityType<? extends Duck> type, Level level) { super(type, level); }

        @Override protected void registerGoals() {
            goalSelector.addGoal(0, new FloatGoal(this));
            goalSelector.addGoal(1, new RandomStrollGoal(this, 1.0, 40));
        }

        @Override protected InteractionResult mobInteract(Player player, InteractionHand hand) {
            if (!player.getItemInHand(hand).isEmpty()) return super.mobInteract(player, hand);
            if (!level().isClientSide) level().broadcastEntityEvent(this, DIP);
            return InteractionResult.sidedSuccess(level().isClientSide);
        }

        @Override public void handleEntityEvent(byte event) {
            if (event == DIP) {
                dip.start(tickCount);
                dipEnds = tickCount + 12; // 0.6 seconds
            } else super.handleEntityEvent(event);
        }

        @Override public void tick() {
            super.tick();
            if (!level().isClientSide) return;
            if (tickCount >= dipEnds) dip.stop();
            idle.animateWhen(!dip.isStarted() && !walkAnimation.isMoving(), tickCount);
        }
    }
}
