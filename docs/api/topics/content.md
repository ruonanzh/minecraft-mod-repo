# Content, storage and data

## Registration and shared behavior

- [DeferredRegister](../neoforge/registries/DeferredRegister.md) collects suppliers and registers entries when the registered event bus fires.
- [DeferredHolder](../neoforge/registries/DeferredHolder.md) provides a holder backed by a resource key before the value is available.
- [RegistryBuilder](../neoforge/registries/RegistryBuilder.md) provides configuration for a custom registry.
- [DataMapType](../neoforge/registries/datamaps/DataMapType.md) associates data-driven values with registry entries.
- [AdvancedDataMapType](../neoforge/registries/datamaps/AdvancedDataMapType.md) adds merge and removal behavior for conflicting data map values.
- [NeoForgeDataMaps](../neoforge/registries/datamaps/builtin/NeoForgeDataMaps.md) exposes built-in maps for fuels, composting and block transformations.
- [ModConfigSpec](../neoforge/common/ModConfigSpec.md) defines configuration values and their constraints.

## Item storage and capabilities

- [Capabilities](../neoforge/capabilities/Capabilities.md) exposes built-in item, fluid and energy capability definitions.
- [RegisterCapabilitiesEvent](../neoforge/capabilities/RegisterCapabilitiesEvent.md) registers capability providers.
- [BlockCapabilityCache](../neoforge/capabilities/BlockCapabilityCache.md) tracks a position and context and responds to capability invalidation.
- [IItemHandler](../neoforge/items/IItemHandler.md) defines slot access, insertion and extraction.
- [ItemStackHandler](../neoforge/items/ItemStackHandler.md) supplies a mutable item stack inventory.
- [ComponentItemHandler](../neoforge/items/ComponentItemHandler.md) writes inventory changes to an immutable data component.
- [ItemHandlerCopySlot](../neoforge/items/ItemHandlerCopySlot.md) supports slots backed by immutable item handlers.
- [SidedInvWrapper](../neoforge/items/wrapper/SidedInvWrapper.md) adapts a sided inventory to the item handler interface.
- [IEnergyStorage](../neoforge/energy/IEnergyStorage.md) defines interaction with energy inventories.
- [ComponentEnergyStorage](../neoforge/energy/ComponentEnergyStorage.md) stores energy through data components.
- [IFluidHandler](../neoforge/fluids/capability/IFluidHandler.md) defines fluid transfer operations.
- [IFluidHandlerItem](../neoforge/fluids/capability/IFluidHandlerItem.md) returns the container after a fluid operation.
- [FluidTank](../neoforge/fluids/capability/templates/FluidTank.md) provides reusable fluid storage.

## Attach additional data

- [AttachmentType](../neoforge/attachment/AttachmentType.md) defines data attached to holders. Mark a block entity changed after modifying its attachments.
- [IAttachmentHolder](../neoforge/attachment/IAttachmentHolder.md) provides access to attachment data.
- [IAttachmentCopyHandler](../neoforge/attachment/IAttachmentCopyHandler.md) supplies a custom copy operation for attachments.

## Fluids and recipes

- [BaseFlowingFluid](../neoforge/fluids/BaseFlowingFluid.md) provides source and flowing fluid implementations.
- [FluidType](../neoforge/fluids/FluidType.md) defines common fluid properties and behavior.
- [CompoundIngredient](../neoforge/common/crafting/CompoundIngredient.md) matches any child ingredient.
- [IntersectionIngredient](../neoforge/common/crafting/IntersectionIngredient.md) requires all child ingredients to match.
- [DataComponentIngredient](../neoforge/common/crafting/DataComponentIngredient.md) matches item components using strict or partial tests.
- [FluidIngredient](../neoforge/fluids/crafting/FluidIngredient.md) represents a fluid matching predicate and its matching stacks.
- [SizedFluidIngredient](../neoforge/fluids/crafting/SizedFluidIngredient.md) adds an amount to a fluid ingredient.
- [IBrewingRecipe](../neoforge/common/brewing/IBrewingRecipe.md) supports flexible brewing recipes.

## Conditions, loot and data generation

- [ModLoadedCondition](../neoforge/common/conditions/ModLoadedCondition.md) tests whether a mod is loaded.
- [TagEmptyCondition](../neoforge/common/conditions/TagEmptyCondition.md) tests whether a tag is empty.
- [ConditionalRecipeOutput](../neoforge/common/crafting/ConditionalRecipeOutput.md) adds conditions to generated recipes.
- [LootModifier](../neoforge/common/loot/LootModifier.md) supplies a base implementation for global loot modifiers.
- [IGlobalLootModifier](../neoforge/common/loot/IGlobalLootModifier.md) requires a registered codec and JSON modifier instances.
- [ExistingFileHelper](../neoforge/common/data/ExistingFileHelper.md) checks existing resources during data generation.
- [DatapackBuiltinEntriesProvider](../neoforge/common/data/DatapackBuiltinEntriesProvider.md) handles references between dynamic registry objects.
- [DataMapProvider](../neoforge/common/data/DataMapProvider.md) generates registry data maps.
- [JsonCodecProvider](../neoforge/common/data/JsonCodecProvider.md) generates JSON using codecs.
- [GlobalLootModifierProvider](../neoforge/common/data/GlobalLootModifierProvider.md) generates global loot modifier data.

## World generation and testing

- [BiomeModifier](../neoforge/common/world/BiomeModifier.md) defines JSON-serializable biome modifications through a codec.
- [BiomeModifiers](../neoforge/common/world/BiomeModifiers.md) supplies stock modifiers for features, carvers and spawns.
- [StructureModifier](../neoforge/common/world/StructureModifier.md) defines JSON-serializable structure modifications.
- [TicketController](../neoforge/common/world/chunk/TicketController.md) manages chunk loading tickets for a specific ID.
- [PoiTypeExtender](../neoforge/common/world/poi/PoiTypeExtender.md) adds block states to existing points of interest.
- [GameTestHolder](../neoforge/gametest/GameTestHolder.md) marks a class for automatic game test registration.
