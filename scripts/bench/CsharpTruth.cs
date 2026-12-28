// What uses what in C#, by Microsoft's own compiler. It reads the code and never runs it.
// Usage: CsharpTruth <source folder> <folder with the reference assemblies of .NET>, with one file name per line on the input.
using System; using System.Collections.Generic; using System.IO; using System.Linq; using System.Text;
using Microsoft.CodeAnalysis; using Microsoft.CodeAnalysis.CSharp; using Microsoft.CodeAnalysis.CSharp.Syntax;

static class CsharpTruth {
    static string Bare(string name) => name.Contains('.') ? name.Substring(name.LastIndexOf('.') + 1) : name;
    /** The type at the top, and the part of it. Everything in a type inside a type belongs to that type. */
    static (string Top, string Part) Place(INamedTypeSymbol type, string member) {
        var path = new List<string>(); for (var at = type; at != null; at = at.ContainingType) path.Insert(0, at.Name);
        return (path[0], path.Count > 1 ? path[1] : member);
    }
    static string Name(ISymbol symbol) => symbol switch {
        IMethodSymbol m => m.MethodKind switch { MethodKind.Constructor or MethodKind.StaticConstructor => "constructor", MethodKind.Destructor => "~", MethodKind.UserDefinedOperator or MethodKind.Conversion => "operator", _ => Bare(m.Name) },
        IPropertySymbol { IsIndexer: true } => "this[]", _ => Bare(symbol.Name) };

    static int Main(string[] args) {
        var root = Path.GetFullPath(args[0]); var symbols = new[] { "NET", "NETCOREAPP", "NET8_0" }.Concat(new[] { 5, 6, 7, 8 }.Select(n => $"NET{n}_0_OR_GREATER")).Concat(new[] { "1_0", "1_1", "2_0", "2_1", "2_2", "3_0", "3_1" }.Select(n => $"NETCOREAPP{n}_OR_GREATER"));
        var options = new CSharpParseOptions(LanguageVersion.Preview, DocumentationMode.None, SourceCodeKind.Regular, symbols);
        var trees = new List<SyntaxTree>(); string? line;
        while ((line = Console.In.ReadLine()) != null) if (line.Length > 0) trees.Add(CSharpSyntaxTree.ParseText(File.ReadAllText(Path.Combine(root, line)), options, line));
        // Many projects switch these on in their project file.
        var usual = CSharpSyntaxTree.ParseText(string.Concat(new[] { "System", "System.Collections.Generic", "System.IO", "System.Linq", "System.Net.Http", "System.Threading", "System.Threading.Tasks" }.Select(n => $"global using global::{n};")), options, "");
        var compilation = CSharpCompilation.Create("Judge", trees.Append(usual), Directory.GetFiles(args[1], "*.dll").Select(file => MetadataReference.CreateFromFile(file)), new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary, allowUnsafe: true, nullableContextOptions: NullableContextOptions.Enable));
        var found = new HashSet<string>(); int unknown = 0;
        foreach (var tree in trees) {
            var model = compilation.GetSemanticModel(tree);
            void Report(SyntaxNode node, ISymbol? symbol) {
                if (symbol is IMethodSymbol { ReducedFrom: { } full }) symbol = full;
                symbol = symbol?.OriginalDefinition;
                if (symbol is IMethodSymbol { AssociatedSymbol: { } owner }) symbol = owner;
                if (symbol is null or ILocalSymbol or IParameterSymbol or ITypeParameterSymbol or INamespaceSymbol or ILabelSymbol or IRangeVariableSymbol or IDiscardSymbol) return;
                if (symbol is IMethodSymbol { MethodKind: MethodKind.LocalFunction or MethodKind.AnonymousFunction or MethodKind.BuiltinOperator or MethodKind.DelegateInvoke or MethodKind.UserDefinedOperator or MethodKind.Conversion }) return;
                var type = symbol as INamedTypeSymbol ?? symbol.ContainingType; if (type == null || type.IsAnonymousType || type.IsTupleType) return;
                // A constructor that nobody wrote, or that stands in the head of the class, is the class.
                var whole = symbol is INamedTypeSymbol || symbol.IsImplicitlyDeclared || symbol is IMethodSymbol { MethodKind: MethodKind.Constructor } made && made.DeclaringSyntaxReferences.All(item => item.GetSyntax() is TypeDeclarationSyntax);
                var declared = (whole ? type : symbol).DeclaringSyntaxReferences; if (declared.Length == 0) return;
                var (top, part) = Place(type, whole ? "" : Name(symbol));
                foreach (var from in Froms(node, model)) foreach (var file in declared.Select(item => item.SyntaxTree.FilePath).Distinct()) if (file.Length > 0) found.Add($"{tree.FilePath}#{from.Top}\t{from.Part}\t{file}#{top}\t{part}");
            }
            ISymbol? Of(SyntaxNode node) {
                var info = model.GetSymbolInfo(node); if (info.Symbol != null) return info.Symbol;
                // A library that is missing leaves the compiler unsure of the overload. When all of them are one name of one class, the answer is still clear.
                if (info.CandidateSymbols.Length > 0 && info.CandidateSymbols.Select(item => (item.Name, item.ContainingType?.OriginalDefinition.ToDisplayString())).Distinct().Count() == 1) return info.CandidateSymbols[0];
                return null;
            }
            foreach (var node in tree.GetRoot().DescendantNodes()) {
                if (node.FirstAncestorOrSelf<UsingDirectiveSyntax>() != null || node.FirstAncestorOrSelf<NameColonSyntax>() != null && node.Parent is NameColonSyntax { Parent: ArgumentSyntax }) continue;
                if (node is SimpleNameSyntax name) { if (name is IdentifierNameSyntax { IsVar: true } || name.Parent is AttributeSyntax) { if (name.Parent is AttributeSyntax mark) { var at = Of(mark); if (at == null) unknown++; else Report(mark, at.ContainingType); } continue; } var symbol = Of(name); if (symbol == null) unknown++; else Report(name, symbol is IMethodSymbol { MethodKind: MethodKind.Constructor } c ? c.ContainingType : symbol); }
                else if (node is BaseObjectCreationExpressionSyntax or ConstructorInitializerSyntax or PrimaryConstructorBaseTypeSyntax or AttributeSyntax or ElementAccessExpressionSyntax or ElementBindingExpressionSyntax) Report(node, Of(node));
            }
        }
        var text = new StringBuilder(); foreach (var item in found.OrderBy(item => item, StringComparer.Ordinal)) text.Append(item).Append('\n');
        Console.Out.Write(text); Console.Error.WriteLine($"unknown {unknown}"); return 0;
    }
    static IEnumerable<(string Top, string Part)> Froms(SyntaxNode node, SemanticModel model) {
        foreach (var at in node.AncestorsAndSelf()) {
            if (at is VariableDeclaratorSyntax { Parent.Parent: BaseFieldDeclarationSyntax } one) { yield return Of(model.GetDeclaredSymbol(one)); yield break; }
            if (at is BaseFieldDeclarationSyntax field) { foreach (var item in field.Declaration.Variables) yield return Of(model.GetDeclaredSymbol(item)); yield break; }
            if (at is ParameterSyntax { Parent.Parent: RecordDeclarationSyntax record } parameter) { yield return Place(model.GetDeclaredSymbol(record)!, node == at || node.FirstAncestorOrSelf<AttributeSyntax>() == null ? parameter.Identifier.ValueText : ""); yield break; }
            if (at is BaseTypeDeclarationSyntax or DelegateDeclarationSyntax) { yield return Place((INamedTypeSymbol)model.GetDeclaredSymbol(at)!, ""); yield break; }
            if (at is MemberDeclarationSyntax and not BaseNamespaceDeclarationSyntax and not GlobalStatementSyntax) { yield return Of(model.GetDeclaredSymbol(at)); yield break; }
        }
        (string, string) Of(ISymbol? symbol) => symbol == null ? ("", "") : Place(symbol.ContainingType, Name(symbol));
    }
}
