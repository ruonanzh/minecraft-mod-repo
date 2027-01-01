package dev.gameragent.model;

import com.google.gson.GsonBuilder;
import java.io.IOException;
import java.lang.reflect.Field;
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
        GEOM + "builders.LayerDefinition", GEOM + "ModelPart", GEOM + "PartPose",
        GEOM + "ModelPart$Cube", GEOM + "ModelPart$Visitor",
        VERTEX + "PoseStack", VERTEX + "PoseStack$Pose", VERTEX + "VertexConsumer"
    );
    private static final Map<String, String> names = new HashMap<>();

    // Resolve classes, methods and fields against the installed client's mappings.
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
                    int end = line.indexOf('(');
                    if (end < 0) end = line.indexOf(" -> ");
                    if (end < 0) continue;
                    String member = line.substring(line.lastIndexOf(' ', end - 1) + 1, end);
                    names.put(type + "." + member, line.substring(line.lastIndexOf(' ') + 1));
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

    private record Bone(String path, String parent, String name, float[] pivot, double[] rotation, int cubes) {}

    // ModelPart.visit emits only cubes. The child map also retains empty joints and leaves.
    private static final class Skeleton {
        private final Method initial = method("ModelPart", "getInitialPose");
        private final Field children = type("ModelPart").getDeclaredField(names.get("ModelPart.children"));
        private final Field[] pivot = new Field[3], angle = new Field[3];

        Skeleton() throws Exception {
            children.setAccessible(true);
            for (int i = 0; i < 3; i++) {
                String key = "PartPose." + "xyz".charAt(i);
                pivot[i] = type("PartPose").getField(names.get(key));
                angle[i] = type("PartPose").getField(names.get(key + "Rot"));
            }
        }

        void collect(Object part, String parent, String name, Map<String, Integer> counts,
                     List<Bone> bones) throws Exception {
            var pose = initial.invoke(part);
            float[] position = new float[3];
            double[] rotation = new double[3];
            for (int i = 0; i < 3; i++) {
                position[i] = pivot[i].getFloat(pose);
                rotation[i] = Math.round(Math.toDegrees(angle[i].getFloat(pose)) * 10000) / 10000.0;
            }
            String path = "/";
            if (parent != null) path = (parent.equals("/") ? "" : parent) + "/" + name;
            bones.add(new Bone(path, parent, name, position, rotation, counts.getOrDefault(path, 0)));
            for (var child : ((Map<?, ?>) children.get(part)).entrySet())
                collect(child.getValue(), path, (String) child.getKey(), counts, bones);
        }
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
        var skeleton = new Skeleton();
        var bones = new TreeMap<String, List<Bone>>();
        var loader = EntityLayers.class.getClassLoader();
        for (var entry : roots.entrySet()) {
            Object key = entry.getKey();
            String id = model.invoke(key) + "#" + layer.invoke(key);
            var cubes = new ArrayList<Object>();
            var counts = new HashMap<String, Integer>();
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
                String path = (String) part[1];
                counts.merge(path.isEmpty() ? "/" : path, 1, Integer::sum);
                cubes.add(List.of(part[1], part[2], vertices));
                return null;
            });
            Object root = bake.invoke(entry.getValue());
            visit.invoke(root, stack.getConstructor().newInstance(), collect);
            var nodes = new ArrayList<Bone>();
            skeleton.collect(root, null, "root", counts, nodes);
            bones.put(id, nodes);
            out.put(id, cubes);
        }
        var gson = new GsonBuilder().serializeNulls().create();
        Files.writeString(Path.of("layers.json"), gson.toJson(Map.of("layers", out, "bones", bones)));
    }
}
