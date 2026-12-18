import java.util.*;
import java.io.*;
public class P {
  public static void main(String[] a) throws Exception {
    Properties p = new Properties();
    try (InputStream in = new FileInputStream(a[0])) { p.load(in); }
    for (String k : p.stringPropertyNames()) {
      String v = p.getProperty(k);
      System.out.println("  " + k + " len=" + v.length() + " value=" + (k.equals("storeFile") ? v : "<masked>"));
    }
    System.out.println("  fileExists=" + new File(a[0]).exists());
  }
}
