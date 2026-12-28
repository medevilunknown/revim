// What uses what in a Java project, according to the Java compiler. Reads files and runs none of the project's code.
import com.sun.source.tree.*;
import com.sun.source.util.*;
import java.io.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import javax.lang.model.element.*;
import javax.tools.*;

public class JavaTruth {
  /** The type at the top of a file that this belongs to. */
  static TypeElement top(Element at) {
    TypeElement found = null;
    for (; at != null && at.getKind() != ElementKind.PACKAGE && at.getKind() != ElementKind.MODULE; at = at.getEnclosingElement()) if (at instanceof TypeElement type) found = type;
    return found;
  }
  /** The part of that type: a method, a field or a type inside it. Empty for the type itself. */
  static String part(Element at) {
    Element inner = null;
    for (; at != null && at.getKind() != ElementKind.PACKAGE; at = at.getEnclosingElement()) {
      Element above = at.getEnclosingElement();
      if (above == null || above.getKind() == ElementKind.PACKAGE) break;
      inner = at;
    }
    if (inner != null && inner.getSimpleName().contentEquals("<clinit>")) return "";
    return inner == null || inner instanceof TypeParameterElement ? "" : inner.getKind() == ElementKind.CONSTRUCTOR ? "constructor" : inner.getSimpleName().toString();
  }
  public static void main(String[] args) throws Exception {
    Path root = Path.of(args[0]).toRealPath();
    List<String> names = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8)).lines().toList();
    JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
    StandardJavaFileManager files = compiler.getStandardFileManager(null, null, StandardCharsets.UTF_8);
    // No annotation processors: they would be the project's own programs. Missing libraries are only reported.
    JavacTask task = (JavacTask) compiler.getTask(new StringWriter(), files, problem -> { }, List.of("-proc:none", "-implicit:none", "-Xmaxerrs", "1", "-classpath", ""), null, files.getJavaFileObjectsFromPaths(names.stream().map(root::resolve).toList()));
    List<CompilationUnitTree> units = new ArrayList<>();
    for (CompilationUnitTree unit : task.parse()) units.add(unit);
    try { task.analyze(); } catch (RuntimeException broken) { System.err.println("The compiler stopped early: " + broken); }
    Trees trees = Trees.instance(task);
    Map<TypeElement, String> where = new HashMap<>();
    Map<CompilationUnitTree, String> paths = new HashMap<>();
    for (CompilationUnitTree unit : units) {
      String path = root.relativize(Path.of(unit.getSourceFile().toUri())).toString().replace('\\', '/');
      paths.put(unit, path);
      for (Tree type : unit.getTypeDecls()) if (trees.getElement(TreePath.getPath(unit, type)) instanceof TypeElement element) where.put(element, path);
    }
    PrintStream out = new PrintStream(new BufferedOutputStream(System.out), false, StandardCharsets.UTF_8);
    Set<String> seen = new HashSet<>();
    int[] unknown = { 0 };
    for (CompilationUnitTree unit : units) new TreePathScanner<Void, Element>() {
      @Override public Void visitImport(ImportTree tree, Element owner) { return null; }
      @Override public Void visitPackage(PackageTree tree, Element owner) { return null; }
      private Element own(Element owner) { Element found = trees.getElement(getCurrentPath()); return found == null || owner != null && !(owner instanceof TypeElement type && top(type) == type) ? owner : found; }
      @Override public Void visitClass(ClassTree tree, Element owner) { return super.visitClass(tree, own(owner)); }
      @Override public Void visitMethod(MethodTree tree, Element owner) { return super.visitMethod(tree, own(owner)); }
      @Override public Void visitVariable(VariableTree tree, Element owner) { return super.visitVariable(tree, own(owner)); }
      private void use(Element owner, boolean stated) {
        Element target = trees.getElement(getCurrentPath());
        if (target == null || target.asType().getKind() == javax.lang.model.type.TypeKind.ERROR) { unknown[0] += 1; return; }
        if (owner == null || target.getKind() == ElementKind.PACKAGE) return;
        if (target instanceof TypeParameterElement) return;
        if (task.getElements().getOrigin(owner) != javax.lang.model.util.Elements.Origin.EXPLICIT) owner = owner.getEnclosingElement();
        String word = target.getSimpleName().toString();
        // `this` and `.class` name no part, and neither does a constructor that nobody wrote.
        if (word.equals("this") || word.equals("super") || word.equals("class")) return;
        if (task.getElements().getOrigin(target) != javax.lang.model.util.Elements.Origin.EXPLICIT) target = target.getEnclosingElement();
        TypeElement to = top(target), from = top(owner);
        if (to == null || from == null || !where.containsKey(to)) return;
        String line = where.get(from) + "#" + from.getSimpleName() + "\t" + part(owner) + "\t" + where.get(to) + "#" + to.getSimpleName() + "\t" + part(target);
        if (seen.add(line)) out.println(line);
      }
      @Override public Void visitIdentifier(IdentifierTree tree, Element owner) { use(owner, true); return super.visitIdentifier(tree, owner); }
      @Override public Void visitMemberSelect(MemberSelectTree tree, Element owner) { use(owner, false); return super.visitMemberSelect(tree, owner); }
      @Override public Void visitMemberReference(MemberReferenceTree tree, Element owner) { use(owner, false); return super.visitMemberReference(tree, owner); }
      @Override public Void visitNewClass(NewClassTree tree, Element owner) { use(owner, false); return super.visitNewClass(tree, owner); }
    }.scan(unit, null);
    out.flush();
    System.err.println("unknown " + unknown[0]);
  }
}
