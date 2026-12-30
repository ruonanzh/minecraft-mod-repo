import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.nio.file.attribute.BasicFileAttributes;

// A closed Minecraft save can still have session.lock. A shared OS lock
// conflicts with the game's exclusive lock without writing to the source.
class CopyWorld {
    public static void main(String[] args) throws IOException {
        Path source = Path.of(args[0]), target = Path.of(args[1]);
        Path lock = source.resolve("session.lock");
        boolean present = Files.exists(lock, LinkOption.NOFOLLOW_LINKS);
        if (present && !Files.isRegularFile(lock, LinkOption.NOFOLLOW_LINKS)) {
            throw new IOException("WORLD_LINK");
        }
        try (var channel = present ? FileChannel.open(lock, StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS) : null;
             var held = present ? channel.tryLock(0, Long.MAX_VALUE, true) : null) {
            if (present && held == null) throw new IOException("WORLD_BUSY");
            Files.walkFileTree(source, new SimpleFileVisitor<>() {
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) throws IOException {
                    if (attrs.isOther() || attrs.isSymbolicLink()) throw new IOException("WORLD_LINK");
                    Files.createDirectory(target.resolve(source.relativize(dir)));
                    return FileVisitResult.CONTINUE;
                }
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                    if (!attrs.isRegularFile() || attrs.isOther() || attrs.isSymbolicLink())
                        throw new IOException("WORLD_LINK");
                    if (!file.equals(lock))
                        Files.copy(file, target.resolve(source.relativize(file)), LinkOption.NOFOLLOW_LINKS);
                    return FileVisitResult.CONTINUE;
                }
            });
            if (!present && Files.exists(lock, LinkOption.NOFOLLOW_LINKS))
                throw new IOException("WORLD_BUSY");
        }
    }
}
