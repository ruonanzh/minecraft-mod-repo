package dev.gameragent;

import net.minecraft.core.registries.Registries;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.MobCategory;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.event.entity.EntityAttributeCreationEvent;
import net.neoforged.neoforge.registries.DeferredHolder;
import net.neoforged.neoforge.registries.DeferredRegister;

@Mod(Main.ID)
public final class Main {
    static final String ID = "resident_merchant";
    private static final DeferredRegister<EntityType<?>> ENTITIES = DeferredRegister.create(Registries.ENTITY_TYPE, ID);
    static final DeferredHolder<EntityType<?>, EntityType<Miller>> MILLER = ENTITIES.register("miller",
            key -> EntityType.Builder.<Miller>of(Miller::new, MobCategory.CREATURE)
                    .sized(0.6F, 1.95F).eyeHeight(1.62F).clientTrackingRange(10).build(key.toString()));

    public Main(IEventBus bus) {
        ENTITIES.register(bus);
        bus.addListener(Main::registerAttributes);
    }

    private static void registerAttributes(EntityAttributeCreationEvent event) {
        event.put(MILLER.get(), Mob.createMobAttributes().build());
    }
}
