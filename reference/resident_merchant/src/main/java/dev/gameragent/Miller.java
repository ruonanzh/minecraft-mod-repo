package dev.gameragent;

import net.minecraft.nbt.CompoundTag;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.npc.WanderingTrader;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.trading.ItemCost;
import net.minecraft.world.item.trading.MerchantOffer;
import net.minecraft.world.level.Level;

public final class Miller extends WanderingTrader {
    private long stockDay;

    public Miller(EntityType<? extends Miller> type, Level level) {
        super(type, level);
        setPersistenceRequired();
        setNoAi(true);
    }

    @Override protected void updateTrades() {
        offers.add(new MerchantOffer(new ItemCost(Items.WHEAT, 5), new ItemStack(Items.BREAD, 2), 3, 0, 0F));
    }

    @Override public InteractionResult mobInteract(Player player, InteractionHand hand) {
        // Restock before the server sends offers to a new customer.
        long today = level().getDayTime() / 24000L;
        if (!level().isClientSide() && !isTrading() && today > stockDay) {
            getOffers().forEach(MerchantOffer::resetUses);
            stockDay = today;
        }
        return super.mobInteract(player, hand);
    }

    // The base class saves each offer and its uses. Only the restock day is extra.
    @Override public void addAdditionalSaveData(CompoundTag tag) {
        super.addAdditionalSaveData(tag);
        tag.putLong("StockDay", stockDay);
    }

    @Override public void readAdditionalSaveData(CompoundTag tag) {
        super.readAdditionalSaveData(tag);
        stockDay = tag.getLong("StockDay");
    }
}
