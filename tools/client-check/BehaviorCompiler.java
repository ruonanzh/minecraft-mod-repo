import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.io.*;
import java.util.*;
import javax.tools.*;

// A separate JDK process keeps the compiler off the render thread and out of NeoForge.
class BehaviorCompiler {
    public static void main(String[] args) throws Exception {
        JavaCompiler javac=ToolProvider.getSystemJavaCompiler();
        Path runs=Path.of(args[0]);
        var libs=Files.readAllLines(Path.of(args[1])).stream().map(Path::of).toList();
        try(var fm=javac.getStandardFileManager(null, Locale.ROOT, StandardCharsets.UTF_8)){
            fm.setLocationFromPaths(StandardLocation.CLASS_PATH,libs);
            var requests=new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8));
            for(String id;(id=requests.readLine())!=null;){
                Path round=runs.resolve(id).resolve("client");
                Path output=Files.createDirectory(round.resolve("classes"));
                fm.setLocationFromPaths(StandardLocation.CLASS_OUTPUT,List.of(output));
                var errors=new StringWriter();
                var source=fm.getJavaFileObjects(round.resolve("Behavior.java"));
                boolean ok=javac.getTask(errors,fm,null,List.of("-proc:none","-encoding","UTF-8","-g"),null,source).call();
                if(!ok)Files.writeString(round.resolve("diagnostics.txt"),errors.toString());
                System.out.println(ok?"OK":"ERROR");
            }
        }
    }
}
