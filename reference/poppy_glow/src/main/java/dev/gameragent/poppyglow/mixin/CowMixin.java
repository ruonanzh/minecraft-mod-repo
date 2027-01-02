package dev.gameragent.poppyglow.mixin;

import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.animal.Cow;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Items;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(Cow.class)
abstract class CowMixin {
    @Inject(method = "mobInteract", at = @At("HEAD"), cancellable = true)
    private void poppyGlow$interact(Player player, InteractionHand hand,
                                    CallbackInfoReturnable<InteractionResult> callback) {
        if (!player.getItemInHand(hand).is(Items.POPPY)) return;

        Cow cow = (Cow) (Object) this;
        boolean client = cow.level().isClientSide;
        if (!client) {
            cow.addEffect(new MobEffectInstance(MobEffects.GLOWING, 100));
        }
        callback.setReturnValue(InteractionResult.sidedSuccess(client));
    }
}
