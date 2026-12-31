package dev.gameragent.checks;

import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.animal.Cat;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.levelgen.Heightmap;

// Use a fresh flat survival world. Reopen the same save to check ownership and sitting.
public class Behavior extends Scenario {
    private UUID pet;
    private boolean muted;
    private boolean followed;

    @Override public void run() throws Exception {
        client(mc -> muted = mc.options.getSoundSourceVolume(SoundSource.MASTER) == 0);
        server((level, player) -> {
            check("muted", muted, true);
            int y = level.getHeight(Heightmap.Types.MOTION_BLOCKING_NO_LEAVES, 8, 8);
            player.teleportTo(level, 8.5, y, 6.5, 0, 26);
            var egg = craftInInventoryGrid(player, "minecraft:salmon", "minecraft:string", "", "minecraft:egg").output();
            check("recipe", BuiltInRegistries.ITEM.getKey(egg.getItem()).toString(), "pocket_pet:harbor_cat_spawn_egg");
            player.setItemInHand(InteractionHand.MAIN_HAND, egg);
            useOn(player, new BlockPos(8, y - 1, 8), Direction.UP);
            var cat = level.getEntitiesOfClass(Cat.class, player.getBoundingBox().inflate(4)).getFirst();
            pet = cat.getUUID();
            check("spawn", BuiltInRegistries.ENTITY_TYPE.getKey(cat.getType()).toString(), "pocket_pet:harbor_cat");
            player.setItemInHand(InteractionHand.MAIN_HAND, item("minecraft:cod", 64));
            for (int i = 0; i < 64 && !cat.isTame(); i++) {
                player.interactOn(cat, InteractionHand.MAIN_HAND);
            }
            check("owner", cat.isOwnedBy(player), true);
            check("sit", cat.isOrderedToSit(), true);
            player.setItemInHand(InteractionHand.MAIN_HAND, ItemStack.EMPTY);
        });
        ticks(40);
        screenshot("tamed");
        rejoin();
        ticks(40);
        server((level, player) -> {
            var cat = (Cat) level.getEntity(pet);
            check("owner-reload", cat.isOwnedBy(player), true);
            check("sit-reload", cat.isOrderedToSit(), true);
            player.interactOn(cat, InteractionHand.MAIN_HAND);
            check("stand", cat.isOrderedToSit(), false);
            player.teleportTo(level, cat.getX(), cat.getY(), cat.getZ() - 11, 0, 12);
        });
        // A cat can wander again after it gets within five blocks of its owner.
        for (int i = 0; i < 25 && !followed; i++) {
            ticks(4);
            server((level, player) -> followed = player.distanceTo(level.getEntity(pet)) <= 5);
        }
        server((level, player) -> check("follow", followed, true));
    }
}
