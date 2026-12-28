// What uses what in Go, by Go's own type checker. It reads the code and never runs it.
// Usage: go run GoTruth.go <source folder>, with one file name per line on the input. The files for each system are read in turn, and what any of them uses counts.
package main

import (
	"bufio"
	"fmt"
	"go/ast"
	"go/build"
	"go/importer"
	"go/parser"
	"go/token"
	"go/types"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

type loader struct {
	root    string
	fset    *token.FileSet
	context build.Context
	files   map[string][]string // folder to file names
	parsed  map[string]*ast.File
	std     types.Importer
	plain   map[string]*types.Package
	modules []module
	found   map[string]bool
	unknown int
}
type module struct{ name, folder string }

// The systems that the reader in goflow.ts knows.
var systems = [][2]string{{"linux", "amd64"}, {"darwin", "arm64"}, {"windows", "amd64"}, {"linux", "arm64"}, {"freebsd", "amd64"}, {"openbsd", "amd64"}, {"netbsd", "amd64"}, {"solaris", "amd64"}, {"aix", "ppc64"}, {"android", "arm64"}, {"js", "wasm"}, {"plan9", "amd64"}, {"linux", "386"}, {"wasip1", "wasm"}, {"linux", "arm"}, {"windows", "arm64"}}

func (l *loader) file(name string) *ast.File {
	if f, ok := l.parsed[name]; ok {
		return f
	}
	f, _ := parser.ParseFile(l.fset, name, must(os.ReadFile(filepath.Join(l.root, name))), parser.SkipObjectResolution)
	l.parsed[name] = f
	return f
}

// The files of a folder that this system builds, by the name of their package.
func (l *loader) group(folder string) (own, tests, outside []*ast.File) {
	for _, name := range l.files[folder] {
		if fits, err := l.context.MatchFile(filepath.Join(l.root, folder), name); err != nil || !fits {
			continue
		}
		f := l.file(path.Join(folder, name))
		if f == nil {
			continue
		}
		switch {
		case !strings.HasSuffix(name, "_test.go"):
			own = append(own, f)
		case strings.HasSuffix(f.Name.Name, "_test"):
			outside = append(outside, f)
		default:
			tests = append(tests, f)
		}
	}
	return
}

func (l *loader) folder(spec string) (string, bool) {
	for _, m := range l.modules {
		if spec == m.name || strings.HasPrefix(spec, m.name+"/") {
			at := path.Join(m.folder, strings.TrimPrefix(spec, m.name))
			_, ok := l.files[at]
			return at, ok
		}
	}
	return "", false
}

func (l *loader) Import(spec string) (*types.Package, error) {
	if at, ok := l.folder(spec); ok {
		if p, ok := l.plain[at]; ok {
			if p == nil {
				return nil, fmt.Errorf("cycle")
			}
			return p, nil
		}
		l.plain[at] = nil
		own, _, _ := l.group(at)
		l.plain[at] = l.check(spec, own, l)
		return l.plain[at], nil
	}
	if strings.Contains(strings.Split(spec, "/")[0], ".") {
		return nil, fmt.Errorf("not here")
	}
	return l.std.Import(spec)
}

type with struct {
	*loader
	spec string
	pkg  *types.Package
}

func (w with) Import(spec string) (*types.Package, error) {
	if spec == w.spec && w.pkg != nil {
		return w.pkg, nil
	}
	return w.loader.Import(spec)
}

func (l *loader) check(spec string, files []*ast.File, from types.Importer) *types.Package {
	info := &types.Info{Uses: map[*ast.Ident]types.Object{}}
	conf := types.Config{Importer: from, Error: func(error) { l.unknown++ }, FakeImportC: true}
	pkg, _ := conf.Check(spec, l.fset, files, info)
	for id, obj := range info.Uses {
		target := l.target(obj)
		if target == "" {
			continue
		}
		file, names, _ := l.around(id.Pos())
		for _, name := range names {
			if name != "_" {
				l.found[row(file, name)+"\t"+target] = true
			}
		}
	}
	return pkg
}
func row(file, name string) string {
	top, part, _ := strings.Cut(name, ".")
	return file + "#" + top + "\t" + part
}

// A definition of the package, a field or a method. Everything inside a function is left out.
func (l *loader) target(obj types.Object) string {
	if obj == nil || obj.Pkg() == nil || !obj.Pos().IsValid() {
		return ""
	}
	field := false
	switch o := obj.(type) {
	case *types.Var:
		obj, field = o.Origin(), o.IsField()
	case *types.Func:
		obj = o.Origin()
		field = o.Type().(*types.Signature).Recv() != nil
	case *types.TypeName, *types.Const:
	default:
		return ""
	}
	if !field && obj.Parent() != obj.Pkg().Scope() {
		return ""
	}
	file, names, inside := l.around(obj.Pos())
	if len(names) == 0 || inside {
		return ""
	}
	name := names[0]
	if len(names) > 1 {
		for _, item := range names {
			if item == obj.Name() || strings.HasSuffix(item, "."+obj.Name()) {
				name = item
			}
		}
	}
	return row(file, name)
}

func has(n ast.Node, at token.Pos) bool { return n != nil && n.Pos() <= at && at < n.End() }
func base(e ast.Expr) string {
	switch t := e.(type) {
	case *ast.StarExpr:
		return base(t.X)
	case *ast.ParenExpr:
		return base(t.X)
	case *ast.IndexExpr:
		return base(t.X)
	case *ast.IndexListExpr:
		return base(t.X)
	case *ast.SelectorExpr:
		return t.Sel.Name
	case *ast.Ident:
		return t.Name
	}
	return ""
}

// The file, and the definition around a place: `Type.Field`, `Type.Method` or a name of the package.
func (l *loader) around(at token.Pos) (string, []string, bool) {
	name := l.fset.Position(at).Filename
	f := l.parsed[name]
	if f == nil {
		return name, nil, false
	}
	for _, d := range f.Decls {
		if !has(d, at) {
			continue
		}
		if fn, ok := d.(*ast.FuncDecl); ok {
			own := fn.Name.Name
			if fn.Recv != nil && len(fn.Recv.List) > 0 {
				own = base(fn.Recv.List[0].Type) + "." + own
			}
			return name, []string{own}, !has(fn.Name, at)
		}
		for _, spec := range d.(*ast.GenDecl).Specs {
			if !has(spec, at) {
				continue
			}
			switch s := spec.(type) {
			case *ast.ValueSpec:
				var names []string
				for _, id := range s.Names {
					names = append(names, id.Name)
				}
				return name, names, false
			case *ast.TypeSpec:
				var list *ast.FieldList
				switch t := s.Type.(type) {
				case *ast.StructType:
					list = t.Fields
				case *ast.InterfaceType:
					list = t.Methods
				}
				if list != nil {
					for _, field := range list.List {
						if !has(field, at) {
							continue
						}
						var names []string
						for _, id := range field.Names {
							names = append(names, s.Name.Name+"."+id.Name)
						}
						if _, open := s.Type.(*ast.StructType); open && len(field.Names) == 0 {
							names = []string{s.Name.Name + "." + base(field.Type)}
						}
						if len(names) > 0 {
							return name, names, false
						}
					}
				}
				return name, []string{s.Name.Name}, false
			}
		}
	}
	return name, nil, false
}

func must[T any](value T, err error) T {
	if err != nil {
		panic(err)
	}
	return value
}

func main() {
	root := must(filepath.Abs(os.Args[1]))
	files := map[string][]string{}
	for lines := bufio.NewScanner(os.Stdin); lines.Scan(); {
		if name := lines.Text(); name != "" {
			files[path.Dir(name)] = append(files[path.Dir(name)], path.Base(name))
		}
	}
	var modules []module
	must(0, filepath.WalkDir(root, func(at string, entry os.DirEntry, err error) error {
		if err == nil && entry.Name() == "go.mod" {
			if name := regexp.MustCompile(`(?m)^module[ \t]+"?([^\s"]+)`).FindSubmatch(must(os.ReadFile(at))); name != nil {
				modules = append(modules, module{string(name[1]), filepath.ToSlash(must(filepath.Rel(root, filepath.Dir(at))))})
			}
		}
		return nil
	}))
	sort.Slice(modules, func(a, b int) bool { return len(modules[a].name) > len(modules[b].name) })
	found, read, seen, unknown := map[string]bool{}, map[string]bool{}, map[string]bool{}, 0
	// The library of Go is read once, for this computer. What it contains is not compared.
	build.Default.CgoEnabled = false
	fset := token.NewFileSet()
	std := importer.ForCompiler(fset, "source", nil)
	for _, system := range systems {
		context := build.Default
		context.GOOS, context.GOARCH = system[0], system[1]
		l := &loader{root: root, fset: fset, context: context, files: files, parsed: map[string]*ast.File{}, std: std, plain: map[string]*types.Package{}, modules: modules, found: found}
		// A system that builds the same files as an earlier one says nothing new.
		var same []string
		for folder, names := range files {
			for _, name := range names {
				if fits, err := l.context.MatchFile(filepath.Join(root, folder), name); err == nil && fits {
					same = append(same, path.Join(folder, name))
				}
			}
		}
		sort.Strings(same)
		if key := strings.Join(same, "\n"); seen[key] {
			continue
		} else {
			seen[key] = true
		}
		for folder := range files {
			own, tests, outside := l.group(folder)
			for _, list := range [][]*ast.File{own, tests, outside} {
				for _, f := range list {
					read[fset.Position(f.Pos()).Filename] = true
				}
			}
			spec := folder
			for _, m := range modules {
				if m.folder == "." || folder == m.folder || strings.HasPrefix(folder, m.folder+"/") {
					spec = strings.TrimSuffix(path.Join(m.name, strings.TrimPrefix(strings.TrimPrefix(folder, m.folder), "/")), "/.")
					break
				}
			}
			pkg, _ := l.Import(spec)
			if len(tests) > 0 {
				pkg = l.check(spec, append(append([]*ast.File{}, own...), tests...), l)
			}
			if len(outside) > 0 {
				l.check(spec+"_test", outside, with{l, spec, pkg})
			}
		}
		unknown += l.unknown
	}
	out := bufio.NewWriter(os.Stdout)
	defer out.Flush()
	for line := range found {
		fmt.Fprintln(out, line)
	}
	// A file that only builds with special settings was not read, so nothing can be said about it.
	for name := range read {
		fmt.Fprintln(out, "read\t"+name)
	}
	fmt.Fprintf(os.Stderr, "%d uses; %d messages about packages that are not here\n", len(found), unknown)
}
