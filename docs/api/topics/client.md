# Client, network and server

Follow the linked declarations for signatures and local Javadoc. Client classes require a client-side loading boundary.

## Register client features

- [EntityRenderersEvent](../neoforge/client/event/EntityRenderersEvent.md) separates layer definitions, renderer registration and additions to existing renderer layers.
- [RegisterColorHandlersEvent](../neoforge/client/event/RegisterColorHandlersEvent.md) exposes separate registration events for block and item colors.
- [RegisterClientExtensionsEvent](../neoforge/client/extensions/common/RegisterClientExtensionsEvent.md) registers client behavior for game objects.
- [IClientItemExtensions](../neoforge/client/extensions/common/IClientItemExtensions.md) exposes item rendering and presentation extensions.
- [RegisterGuiLayersEvent](../neoforge/client/event/RegisterGuiLayersEvent.md) registers named GUI layers during client setup.
- [RegisterClientCommandsEvent](../neoforge/client/event/RegisterClientCommandsEvent.md) provides a dispatcher for commands handled on the client.
- [RegisterClientReloadListenersEvent](../neoforge/client/event/RegisterClientReloadListenersEvent.md) adds listeners to the client resource manager.
- [RegisterClientTooltipComponentFactoriesEvent](../neoforge/client/event/RegisterClientTooltipComponentFactoriesEvent.md) connects tooltip data types to client component factories.
- [RegisterMapDecorationRenderersEvent](../neoforge/client/gui/map/RegisterMapDecorationRenderersEvent.md) supports dynamic map decorations beyond a single atlas texture.

## Observe client activity

- [ClientTickEvent](../neoforge/client/event/ClientTickEvent.md) distinguishes work before and after each client tick.
- [ClientPlayerNetworkEvent](../neoforge/client/event/ClientPlayerNetworkEvent.md) distinguishes login, logout and replacement of the player on respawn.
- [ClientChatEvent](../neoforge/client/event/ClientChatEvent.md) fires before the client sends a chat message.
- [ClientChatReceivedEvent](../neoforge/client/event/ClientChatReceivedEvent.md) distinguishes received player and system messages.
- [InputEvent](../neoforge/client/event/InputEvent.md) groups input hooks for different device actions.
- [MovementInputUpdateEvent](../neoforge/client/event/MovementInputUpdateEvent.md) runs after player movement inputs are updated.
- [ContainerScreenEvent](../neoforge/client/event/ContainerScreenEvent.md) exposes background and foreground rendering phases for container screens.
- [PlaySoundEvent](../neoforge/client/event/sound/PlaySoundEvent.md) fires before the sound engine plays a sound.

## Choose a model approach

- [BakedModelWrapper](../neoforge/client/model/BakedModelWrapper.md) delegates model operations to an existing baked model.
- [CompositeModel](../neoforge/client/model/CompositeModel.md) combines named child models.
- [SeparateTransformsModel](../neoforge/client/model/SeparateTransformsModel.md) selects submodels by item display context.
- [DynamicFluidContainerModel](../neoforge/client/model/DynamicFluidContainerModel.md) retextures container rendering to match the contained fluid.
- [ModelData](../neoforge/client/model/data/ModelData.md) carries properties to baked models for rendering.
- [ModelDataManager](../neoforge/client/model/data/ModelDataManager.md) manages model data lifecycles within a level.
- [IGeometryLoader](../neoforge/client/model/geometry/IGeometryLoader.md) loads custom unbaked geometry for baking.
- [SimpleUnbakedGeometry](../neoforge/client/model/geometry/SimpleUnbakedGeometry.md) supplies quads through a builder for simpler custom geometry.
- [ObjLoader](../neoforge/client/model/obj/ObjLoader.md) loads OBJ models and works with their material definitions.
- [QuadBakingVertexConsumer](../neoforge/client/model/pipeline/QuadBakingVertexConsumer.md) converts submitted vertex data into baked quads.
- [SmoothQuadLighter](../neoforge/client/model/lighting/SmoothQuadLighter.md) uses ambient occlusion and light interpolation for quads.
- [IRenderable](../neoforge/client/model/renderable/IRenderable.md) provides a common rendering interface using a buffer source.

## Generate assets and handle presentation

- [BlockStateProvider](../neoforge/client/model/generators/BlockStateProvider.md) generates blockstate files and associated model definitions.
- [ItemModelProvider](../neoforge/client/model/generators/ItemModelProvider.md) provides item model data generation.
- [VariantBlockStateBuilder](../neoforge/client/model/generators/VariantBlockStateBuilder.md) builds variant blockstate configurations.
- [MultiPartBlockStateBuilder](../neoforge/client/model/generators/MultiPartBlockStateBuilder.md) builds multipart blockstate definitions.
- [AnimationLoader](../neoforge/client/entity/animation/json/AnimationLoader.md) loads entity animation definitions from JSON resources.
- [AnimationTypeManager](../neoforge/client/entity/animation/json/AnimationTypeManager.md) manages custom animation targets and interpolation functions.
- [IConfigScreenFactory](../neoforge/client/gui/IConfigScreenFactory.md) supplies a mod configuration screen through a registered extension point.
- [ExtendedSlider](../neoforge/client/gui/widget/ExtendedSlider.md) provides a numeric slider with optional step size.
- [IKeyConflictContext](../neoforge/client/settings/IKeyConflictContext.md) defines when a key mapping is active and can conflict.

## Exchange payloads

- [RegisterPayloadHandlersEvent](../neoforge/network/event/RegisterPayloadHandlersEvent.md) fires during network registry setup.
- [PayloadRegistrar](../neoforge/network/registration/PayloadRegistrar.md) registers custom payload handlers for the selected protocol phases and directions.
- [IPayloadContext](../neoforge/network/handling/IPayloadContext.md) provides common handling context, including work scheduling.
- [HandlerThread](../neoforge/network/registration/HandlerThread.md) identifies the default handling thread for registered handlers.
- [MainThreadPayloadHandler](../neoforge/network/handling/MainThreadPayloadHandler.md) wraps a handler to execute on the main thread.
- [DirectionalPayloadHandler](../neoforge/network/handling/DirectionalPayloadHandler.md) combines separate handlers for opposite directions.
- [PacketDistributor](../neoforge/network/PacketDistributor.md) sends packets to different sets of recipients.
- [IContainerFactory](../neoforge/network/IContainerFactory.md) reads extra data when constructing the client copy of a menu.
- [RegisterConfigurationTasksEvent](../neoforge/network/event/RegisterConfigurationTasksEvent.md) gathers server configuration tasks for a connecting client.
- [ICustomConfigurationTask](../neoforge/network/configuration/ICustomConfigurationTask.md) describes a task during connection configuration.
- [GenericPacketSplitter](../neoforge/network/filters/GenericPacketSplitter.md) splits packets too large to send in one piece.

## Work with server facilities

- [ServerLifecycleHooks](../neoforge/server/ServerLifecycleHooks.md) exposes server lifecycle hooks and server access.
- [PermissionGatherEvent](../neoforge/server/permission/events/PermissionGatherEvent.md) gathers permission nodes and the permission handler selection.
- [PermissionNode](../neoforge/server/permission/nodes/PermissionNode.md) defines a typed permission with a default resolver.
- [PermissionAPI](../neoforge/server/permission/PermissionAPI.md) queries permissions through the active handler.
- [IPermissionHandler](../neoforge/server/permission/handler/IPermissionHandler.md) manages nodes and resolves permission queries.
- [TimeTracker](../neoforge/server/timings/TimeTracker.md) collects update timing data for ticking objects.
