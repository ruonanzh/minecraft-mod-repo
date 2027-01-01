package dev.gameragent;

import net.minecraft.client.model.geom.ModelLayerLocation;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.renderer.entity.EntityRendererProvider;
import net.minecraft.client.renderer.entity.MobRenderer;
import net.minecraft.resources.ResourceLocation;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.client.entity.animation.json.AnimationHolder;
import net.neoforged.neoforge.client.entity.animation.json.AnimationLoader;
import net.neoforged.neoforge.client.event.EntityRenderersEvent;

@EventBusSubscriber(modid = Main.ID, value = Dist.CLIENT)
public final class DuckRenderer extends MobRenderer<Main.Duck, DuckRenderer.MovingDuck> {
    private static final ModelLayerLocation LAYER = new ModelLayerLocation(id("duck"), "main");
    private static final ResourceLocation SKIN = id("textures/entity/duck.png");

    private static ResourceLocation id(String path) {
        return ResourceLocation.fromNamespaceAndPath(Main.ID, path);
    }

    @SubscribeEvent public static void layers(EntityRenderersEvent.RegisterLayerDefinitions event) {
        event.registerLayerDefinition(LAYER, DuckModel::createBodyLayer);
    }

    @SubscribeEvent public static void renderers(EntityRenderersEvent.RegisterRenderers event) {
        event.registerEntityRenderer(Main.DUCK.get(), DuckRenderer::new);
    }

    DuckRenderer(EntityRendererProvider.Context context) {
        super(context, new MovingDuck(context.bakeLayer(LAYER)), 0.35F);
    }

    @Override public ResourceLocation getTextureLocation(Main.Duck duck) { return SKIN; }

    // Keep triggers here so the exporter can replace DuckModel.java.
    static final class MovingDuck extends DuckModel<Main.Duck> {
        private final AnimationHolder idle = clip("idle"), walk = clip("walk"), dip = clip("dip");

        MovingDuck(ModelPart root) { super(root); }

        private static AnimationHolder clip(String name) {
            return AnimationLoader.INSTANCE.getAnimationHolder(id("duck/" + name));
        }

        @Override public void setupAnim(Main.Duck duck, float swing, float amount, float age, float yaw, float pitch) {
            super.setupAnim(duck, swing, amount, age, yaw, pitch);
            animate(duck.idle, idle, age);
            animateWalk(walk, swing, amount, 1.6F, 2.4F);
            animate(duck.dip, dip, age);
        }
    }
}
