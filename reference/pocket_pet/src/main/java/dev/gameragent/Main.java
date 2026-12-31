package dev.gameragent;

import net.minecraft.core.registries.Registries;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.MobCategory;
import net.minecraft.world.entity.animal.Cat;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.item.Item;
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
    static final String ID = "pocket_pet";
    private static final DeferredRegister<EntityType<?>> ENTITIES = DeferredRegister.create(Registries.ENTITY_TYPE, ID);
    private static final DeferredRegister.Items ITEMS = DeferredRegister.createItems(ID);

    // A separate type keeps the vanilla cat's taming, owner commands, AI and save data.
    static final DeferredHolder<EntityType<?>, EntityType<Cat>> CAT = ENTITIES.register("harbor_cat",
            key -> EntityType.Builder.<Cat>of(Cat::new, MobCategory.CREATURE)
                    .sized(0.6F, 0.7F).eyeHeight(0.35F).clientTrackingRange(8).build(key.toString()));
    private static final DeferredItem<DeferredSpawnEggItem> EGG = ITEMS.register("harbor_cat_spawn_egg",
            () -> new DeferredSpawnEggItem(CAT, 0x247080, 0xffba72, new Item.Properties()));

    public Main(IEventBus bus) {
        ENTITIES.register(bus);
        ITEMS.register(bus);
        bus.addListener(Main::registerAttributes);
        bus.addListener(Main::addToTab);
    }

    private static void registerAttributes(EntityAttributeCreationEvent event) {
        event.put(CAT.get(), Cat.createAttributes().build());
    }

    private static void addToTab(BuildCreativeModeTabContentsEvent event) {
        if (event.getTabKey().equals(CreativeModeTabs.SPAWN_EGGS)) event.accept(EGG.get());
    }
}
