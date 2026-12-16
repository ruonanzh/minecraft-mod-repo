package dev.gameragent.lamp;

import com.mojang.serialization.MapCodec;
import net.minecraft.core.BlockPos;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.CreativeModeTabs;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.SoundType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.BlockStateProperties;
import net.minecraft.world.level.block.state.properties.BooleanProperty;
import net.minecraft.world.level.gameevent.GameEvent;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.shapes.CollisionContext;
import net.minecraft.world.phys.shapes.VoxelShape;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.neoforge.event.BuildCreativeModeTabContentsEvent;
import net.neoforged.neoforge.registries.DeferredBlock;
import net.neoforged.neoforge.registries.DeferredItem;
import net.neoforged.neoforge.registries.DeferredRegister;

@Mod("pi_lamp")
public final class PiLamp {
    private static final BooleanProperty LIT = BlockStateProperties.LIT;
    private static final DeferredRegister.Blocks BLOCKS = DeferredRegister.createBlocks("pi_lamp");
    private static final DeferredRegister.Items ITEMS = DeferredRegister.createItems("pi_lamp");
    private static final DeferredBlock<LampBlock> LAMP = BLOCKS.registerBlock("waystation_lamp",
            LampBlock::new, BlockBehaviour.Properties.of().strength(1.0F).sound(SoundType.LANTERN)
                    .noOcclusion().lightLevel(state -> state.getValue(LIT) ? 15 : 0));
    private static final DeferredItem<BlockItem> ITEM = ITEMS.registerSimpleBlockItem(LAMP);

    public PiLamp(IEventBus bus) {
        BLOCKS.register(bus);
        ITEMS.register(bus);
        bus.addListener(PiLamp::addToTab);
    }

    private static void addToTab(BuildCreativeModeTabContentsEvent event) {
        if (event.getTabKey().equals(CreativeModeTabs.FUNCTIONAL_BLOCKS)) event.accept(ITEM.get());
    }

    public static final class LampBlock extends Block {
        private static final MapCodec<LampBlock> CODEC = simpleCodec(LampBlock::new);
        private static final VoxelShape SHAPE = Block.box(1, 0, 1, 15, 16, 15);

        LampBlock(Properties props) {
            super(props);
            registerDefaultState(stateDefinition.any().setValue(LIT, false));
        }
        @Override protected MapCodec<LampBlock> codec() { return CODEC; }
        @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> builder) {
            builder.add(LIT);
        }
        @Override protected VoxelShape getShape(BlockState state, BlockGetter level, BlockPos pos, CollisionContext context) {
            return SHAPE;
        }
        @Override protected InteractionResult useWithoutItem(BlockState state, Level level, BlockPos pos,
                Player player, BlockHitResult hit) {
            if (!player.getMainHandItem().isEmpty()) return InteractionResult.PASS;
            if (!level.isClientSide) {
                boolean on = !state.getValue(LIT);
                BlockState next = state.setValue(LIT, on);
                if (!level.setBlock(pos, next, Block.UPDATE_ALL)) return InteractionResult.FAIL;
                level.playSound(null, pos, SoundEvents.LEVER_CLICK, SoundSource.BLOCKS, 0.5F, on ? 0.65F : 0.5F);
                level.gameEvent(player, GameEvent.BLOCK_CHANGE, pos);
            }
            return InteractionResult.sidedSuccess(level.isClientSide);
        }
    }
}
