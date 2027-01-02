import com.sun.source.tree.*;
import com.sun.source.util.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.ZipFile;
import javax.lang.model.element.Modifier;
import javax.tools.*;

// Parse declarations only. This does not load the mod classes or resolve their dependencies.
public class Declarations {
    private static final String PREFIX = "net/neoforged/neoforge/";
    private final DocTrees docs;

    Declarations(JavacTask task) {
        docs = DocTrees.instance(task);
    }

    record Source(String path, String text) {
        JavaFileObject file() {
            return new SimpleJavaFileObject(URI.create("mem:///" + path), JavaFileObject.Kind.SOURCE) {
                public CharSequence getCharContent(boolean ignoreErrors) { return text; }
            };
        }
    }

    private static String encode(String text) {
        return Base64.getEncoder().encodeToString(text.getBytes(StandardCharsets.UTF_8));
    }

    private void emit(TreePath path, String kind, String owner, String label) {
        var unit = path.getCompilationUnit();
        long position = docs.getSourcePositions().getStartPosition(unit, path.getLeaf());
        long line = unit.getLineMap().getLineNumber(position);
        var doc = docs.getDocCommentTree(path);
        String comment = Objects.requireNonNullElse(docs.getDocComment(path), "").strip();
        String first = doc == null || !kind.equals("type") ? "" :
            String.join("", doc.getFirstSentence().stream().map(Object::toString).toList());
        System.out.println(String.join("\t", unit.getSourceFile().toUri().getPath().substring(1),
            kind, owner, Long.toString(line), encode(label), encode(comment), encode(first)));
    }

    private static boolean visible(ModifiersTree modifiers, boolean implicit) {
        var flags = modifiers.getFlags();
        return flags.contains(Modifier.PUBLIC) || flags.contains(Modifier.PROTECTED)
            || (implicit && !flags.contains(Modifier.PRIVATE));
    }

    private void visit(TreePath path, String name) {
        var type = (ClassTree) path.getLeaf();
        emit(path, "type", name, type.getSimpleName().toString());
        boolean implicit = type.getKind() == Tree.Kind.INTERFACE || type.getKind() == Tree.Kind.ANNOTATION_TYPE;
        for (var member : type.getMembers()) {
            var child = new TreePath(path, member);
            if (member instanceof ClassTree nested && visible(nested.getModifiers(), implicit)) {
                visit(child, name + "$" + nested.getSimpleName());
            } else if (member instanceof MethodTree m && visible(m.getModifiers(), implicit)) {
                String head = m.getReturnType() == null ? type.getSimpleName().toString() : m.getReturnType() + " " + m.getName();
                var params = m.getParameters().stream().map(v -> v.getType() + " " + v.getName()).toList();
                emit(child, "member", name, head + "(" + String.join(", ", params) + ")");
            } else if (member instanceof VariableTree v && visible(v.getModifiers(), implicit)) {
                emit(child, "member", name, v.getType() + " " + v.getName());
            }
        }
    }

    public static void main(String[] args) throws Exception {
        var compiler = ToolProvider.getSystemJavaCompiler();
        var diagnostics = new DiagnosticCollector<JavaFileObject>();
        try (var archive = new ZipFile(args[0]);
             var files = compiler.getStandardFileManager(null, Locale.ROOT, StandardCharsets.UTF_8)) {
            var names = archive.stream().map(e -> e.getName())
                .filter(n -> n.startsWith(PREFIX) && n.endsWith(".java") && !n.endsWith("/package-info.java"))
                .sorted().toList();
            // Release each batch of syntax trees before parsing the next one.
            for (int i = 0; i < names.size(); i += 100) {
                var inputs = new ArrayList<JavaFileObject>();
                for (String name : names.subList(i, Math.min(i + 100, names.size()))) {
                    try (var stream = archive.getInputStream(archive.getEntry(name))) {
                        String text = new String(stream.readAllBytes(), StandardCharsets.UTF_8);
                        inputs.add(new Source(name.substring(PREFIX.length()), text).file());
                    }
                }
                var task = (JavacTask) compiler.getTask(null, files, diagnostics,
                    List.of("-proc:none", "--release", "21"), null, inputs);
                var reader = new Declarations(task);
                for (var unit : task.parse()) {
                    var root = new TreePath(unit);
                    for (var t : unit.getTypeDecls()) {
                        if (t instanceof ClassTree c && visible(c.getModifiers(), false)) {
                            reader.visit(new TreePath(root, c), c.getSimpleName().toString());
                        }
                    }
                }
                for (var d : diagnostics.getDiagnostics()) {
                    if (d.getKind() == Diagnostic.Kind.ERROR) throw new IllegalArgumentException(d.toString());
                }
            }
        }
    }
}
