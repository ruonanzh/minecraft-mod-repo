package dev.gameragent.model;

import com.google.gson.Gson;
import java.io.IOException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

// Run in Java 21 source-file mode with the Launcher client and its libraries.
public final class EntityLayers {
    private static final String GEOM = "net.minecraft.client.model.geom.";
    private static final String VERTEX = "com.mojang.blaze3d.vertex.";
    private static final Set<String> TYPES = Set.of(
        "net.minecraft.SharedConstants", "net.minecraft.server.Bootstrap",
        GEOM + "LayerDefinitions", GEOM + "ModelLayerLocation",
        GEOM + "builders.LayerDefinition", GEOM + "ModelPart",
        GEOM + "ModelPart$Cube", GEOM + "ModelPart$Visitor",
        VERTEX + "PoseStack", VERTEX + "PoseStack$Pose", VERTEX + "VertexConsumer"
    );
    private static final Map<String, String> names = new HashMap<>();

    // Resolve the public classes and methods against the installed client's mappings.
    private static void readMappings(Path mappings) throws IOException {
        try (var input = Files.newBufferedReader(mappings)) {
            String type = null;
            for (String line; (line = input.readLine()) != null; ) {
                if (line.endsWith(":") && !line.startsWith("#")) {
                    int arrow = line.indexOf(" -> ");
                    if (arrow < 0) continue;
                    String full = line.substring(0, arrow);
                    type = TYPES.contains(full) ? full.substring(full.lastIndexOf('.') + 1) : null;
                    if (type != null) names.put(type, line.substring(arrow + 4, line.length() - 1));
                } else if (type != null && line.startsWith("    ")) {
                    int args = line.indexOf('(');
                    if (args < 0) continue;
                    String method = line.substring(line.lastIndexOf(' ', args) + 1, args);
                    names.put(type + "." + method, line.substring(line.lastIndexOf(' ') + 1));
                }
            }
        }
    }

    private static Class<?> type(String name) throws ClassNotFoundException {
        return Class.forName(names.get(name), false, EntityLayers.class.getClassLoader());
    }

    private static Method method(String owner, String name, Class<?>... args) throws Exception {
        return type(owner).getMethod(names.get(owner + "." + name), args);
    }

    public static void main(String[] args) throws Exception {
        readMappings(Path.of(args[0]));
        method("SharedConstants", "tryDetectVersion").invoke(null);
        method("Bootstrap", "bootStrap").invoke(null);
        var roots = (Map<?, ?>) method("LayerDefinitions", "createRoots").invoke(null);
        Method model = method("ModelLayerLocation", "getModel");
        Method layer = method("ModelLayerLocation", "getLayer");
        Method bake = method("LayerDefinition", "bakeRoot");
        Class<?> stack = type("PoseStack");
        Class<?> visitor = type("ModelPart$Visitor");
        Class<?> vertex = type("VertexConsumer");
        Method visit = method("ModelPart", "visit", stack, visitor);
        Method compile = method("ModelPart$Cube", "compile", type("PoseStack$Pose"),
            vertex, int.class, int.class, int.class);

        var out = new TreeMap<String, Object>();
        var loader = EntityLayers.class.getClassLoader();
        for (var entry : roots.entrySet()) {
            Object key = entry.getKey();
            String id = model.invoke(key) + "#" + layer.invoke(key);
            var cubes = new ArrayList<Object>();
            // visit supplies the pose, part path, cube index and cube in that order.
            Object collect = Proxy.newProxyInstance(loader, new Class<?>[]{visitor}, (q, m, part) -> {
                var vertices = new ArrayList<float[]>();
                Object sink = Proxy.newProxyInstance(loader, new Class<?>[]{vertex}, (b, add, v) -> {
                    // The 1.21.1 cube emits XYZ, color, UV, overlay, light and normal.
                    if (v.length != 11) throw new IllegalArgumentException(add.toString());
                    vertices.add(new float[]{
                        (float) v[0] * 16, (float) v[1] * 16, (float) v[2] * 16,
                        (float) v[4], (float) v[5], (float) v[8], (float) v[9], (float) v[10]
                    });
                    return null;
                });
                compile.invoke(part[3], part[0], sink, 0, 0, -1);
                cubes.add(List.of(part[1], part[2], vertices));
                return null;
            });
            visit.invoke(bake.invoke(entry.getValue()), stack.getConstructor().newInstance(), collect);
            out.put(id, cubes);
        }
        Files.writeString(Path.of("layers.json"), new Gson().toJson(out));
    }
}
