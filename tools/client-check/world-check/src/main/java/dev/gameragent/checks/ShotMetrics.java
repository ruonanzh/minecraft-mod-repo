package dev.gameragent.checks;

import java.io.IOException;
import java.nio.file.Path;
import java.util.*;
import javax.imageio.ImageIO;

/** Shared by the in-game probe and a separate, offline PNG check after the client exits. */
public final class ShotMetrics {
    private ShotMetrics() {}
    static Map<String,Object> read(Path png) throws IOException {
        var img=ImageIO.read(png.toFile());
        if(img==null || img.getWidth()<=256 || img.getHeight()<=200)throw new IOException("BAD_PNG");
        int width=img.getWidth(),height=img.getHeight();
        double sum=0, surround=0;
        int n=0, s=0,missing=0;
        for(int y=0;y<height;y++)for(int x=0;x<width;x++){
            int pix=img.getRGB(x,y),r=pix>>16&255,g=pix>>8&255,b=pix&255;
            if(r>135 && b>135 && g<40)missing++;
            double v=0.2126*r+0.7152*g+0.0722*b;
            int dx=Math.abs(x-width/2),dy=Math.abs(y-height/2);
            if(dx<height/16 && dy<height/16){sum+=v;n++;}
            if(dx>height/5 && dx<height/2 && dy<height/3){surround+=v;s++;}
        }
        var out=new LinkedHashMap<String,Object>();
        out.put("size",List.of(width,height));
        out.put("lampMean",Math.round(100*sum/n)/100.0);out.put("roomMean",Math.round(100*surround/s)/100.0);
        out.put("magentaPixels",missing);return out;
    }

    public static void main(String[] args) throws Exception {
        for(String file:args) {
            var metrics=read(Path.of(file));
            System.out.println(metrics.get("lampMean")+" "+metrics.get("roomMean")+" "+metrics.get("magentaPixels"));
        }
    }
}
