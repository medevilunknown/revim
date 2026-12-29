// What uses what in Kotlin, by JetBrains' own compiler. It reads the code and never runs it.
// Usage: KotlinTruth <source folder> <jars, separated by a colon>, with one file name per line on the input.
import com.intellij.openapi.util.Disposer
import com.intellij.psi.*
import com.intellij.psi.util.PsiTreeUtil
import org.jetbrains.kotlin.cli.common.messages.*
import org.jetbrains.kotlin.cli.common.config.addKotlinSourceRoots
import org.jetbrains.kotlin.cli.jvm.compiler.*
import org.jetbrains.kotlin.cli.jvm.config.*
import org.jetbrains.kotlin.asJava.unwrapped
import org.jetbrains.kotlin.config.*
import org.jetbrains.kotlin.descriptors.*
import org.jetbrains.kotlin.descriptors.impl.TypeAliasConstructorDescriptor
import org.jetbrains.kotlin.lexer.KtTokens
import org.jetbrains.kotlin.psi.*
import org.jetbrains.kotlin.resolve.*
import org.jetbrains.kotlin.synthetic.SyntheticJavaPropertyDescriptor
import java.io.File

/** The definition around a place: a name of the file, and the part of it. A companion object counts as its class. */
fun around(element: PsiElement): String? {
    var parts = false // Only a class has parts. What a function declares for itself belongs to the function.
    val names = generateSequence(element) { if (it is PsiFile) null else it.parent }.mapNotNull { at ->
        val name = when (at) {
            is KtObjectDeclaration -> if (at.isObjectLiteral() || at.isCompanion()) null else at.name
            is KtParameter -> if (at.hasValOrVar()) at.name else null
            is KtSecondaryConstructor -> "constructor"
            is KtConstructor<*>, is KtFunctionLiteral, is KtPropertyAccessor, is KtDestructuringDeclarationEntry, is KtTypeParameter -> null
            is KtNamedDeclaration -> at.name
            is PsiAnonymousClass, is PsiTypeParameter -> null
            is PsiClass -> at.name
            is PsiMethod -> if (at.isConstructor) "constructor" else at.name
            is PsiField -> at.name
            else -> null
        }
        // A value inside `init` belongs to the class around it.
        if (name == null || at !is KtClassOrObject && isLocal(at)) null else { parts = at is KtClassOrObject || at is PsiClass; name }
    }.toList().asReversed()
    return if (names.isEmpty()) null else names[0] + "\t" + (if (parts) names.drop(1).firstOrNull() else null).orEmpty()
}
/** Things inside a function are not definitions of their own. */
fun isLocal(element: PsiElement): Boolean = when (element) {
    is KtTypeParameter, is PsiParameter, is PsiTypeParameter -> true
    is KtParameter -> !element.hasValOrVar()
    is KtPrimaryConstructor -> isLocal(element.getContainingClassOrObject())
    is KtDeclaration -> generateSequence(element.parent) { if (it is PsiFile) null else it.parent }.any { it is KtFunction || it is KtProperty || it is KtAnonymousInitializer || it is KtPropertyAccessor || it is KtObjectDeclaration && it.isObjectLiteral() || it is KtSuperTypeList }
    else -> false
}
fun sources(found: DeclarationDescriptor): List<PsiElement> = when (found) {
    is ConstructorDescriptor -> if (found is TypeAliasConstructorDescriptor) sources(found.typeAliasDescriptor) else listOfNotNull(DescriptorToSourceUtils.getSourceFromDescriptor(found.original), DescriptorToSourceUtils.getSourceFromDescriptor(found.constructedClass))
    is SyntheticJavaPropertyDescriptor -> sources(found.getMethod)
    is CallableMemberDescriptor -> if (found.kind.isReal && found.kind != CallableMemberDescriptor.Kind.DELEGATION || found.kind == CallableMemberDescriptor.Kind.SYNTHESIZED) listOfNotNull(DescriptorToSourceUtils.getSourceFromDescriptor(found.original)) else found.original.overriddenDescriptors.take(1).flatMap { sources(it) }
    else -> listOfNotNull(DescriptorToSourceUtils.getSourceFromDescriptor(found.original))
}

fun main(args: Array<String>) {
    val root = File(args[0]).canonicalFile; val names = generateSequence(::readLine).filter { it.isNotEmpty() }.toList()
    val configuration = CompilerConfiguration().apply {
        put(CommonConfigurationKeys.MODULE_NAME, "judge")
        put(CommonConfigurationKeys.MESSAGE_COLLECTOR_KEY, MessageCollector.NONE)
        put(CommonConfigurationKeys.LANGUAGE_VERSION_SETTINGS, LanguageVersionSettingsImpl(LanguageVersion.KOTLIN_1_9, ApiVersion.KOTLIN_1_9, mapOf(), mapOf(LanguageFeature.MultiPlatformProjects to LanguageFeature.State.ENABLED, LanguageFeature.ContextReceivers to LanguageFeature.State.ENABLED)))
        put(JVMConfigurationKeys.JDK_HOME, File(System.getProperty("java.home")))
        addJvmClasspathRoots(args[1].split(File.pathSeparator).map(::File))
        addKotlinSourceRoots(names.filter { it.endsWith(".kt") }.map { File(root, it).path })
        addJavaSourceRoots(names.filter { it.endsWith(".java") }.map { File(root, it) })
    }
    val environment = KotlinCoreEnvironment.createForProduction(Disposer.newDisposable(), configuration, EnvironmentConfigFiles.JVM_CONFIG_FILES)
    val files = environment.getSourceFiles()
    val context = TopDownAnalyzerFacadeForJVM.analyzeFilesWithJavaIntegration(environment.project, files, CliBindingTrace(environment.project), configuration, environment::createPackagePartProvider).bindingContext
    val found = sortedSetOf<String>(); var unknown = 0
    fun path(element: PsiElement) = element.containingFile.virtualFile?.path?.let { File(it).relativeToOrNull(root)?.invariantSeparatorsPath }
    fun use(at: PsiElement, target: DeclarationDescriptor) {
        val (a, b) = (around(at) ?: return).split("\t")
        for (source in sources(target)) { if (isLocal(source)) continue; val (c, d) = (around(source) ?: continue).split("\t"); found += "${path(at)}#$a\t$b\t${path(source) ?: continue}#$c\t$d" }
    }
    for (file in files) PsiTreeUtil.collectElementsOfType(file, KtElement::class.java).forEach { at ->
        // What the compiler calls without a name in the code: `for (x in y)`, `val (a, b) = y`, `val a by y`, `y[1] = 2`.
        when (at) {
            is KtForExpression -> at.loopRange?.let { range -> listOf(BindingContext.LOOP_RANGE_ITERATOR_RESOLVED_CALL, BindingContext.LOOP_RANGE_HAS_NEXT_RESOLVED_CALL, BindingContext.LOOP_RANGE_NEXT_RESOLVED_CALL).forEach { slice -> context[slice, range]?.let { use(at, it.resultingDescriptor) } } }
            is KtDestructuringDeclarationEntry -> context[BindingContext.COMPONENT_RESOLVED_CALL, at]?.let { use(at, it.resultingDescriptor) }
            is KtProperty -> if (at.hasDelegate()) (context[BindingContext.DECLARATION_TO_DESCRIPTOR, at] as? VariableDescriptorWithAccessors)?.let { own ->
                context[BindingContext.PROVIDE_DELEGATE_RESOLVED_CALL, own]?.let { use(at, it.resultingDescriptor) }
                listOfNotNull(own.getter, own.setter).forEach { accessor -> context[BindingContext.DELEGATED_PROPERTY_RESOLVED_CALL, accessor]?.let { use(at, it.resultingDescriptor) } }
            }
            is KtArrayAccessExpression -> listOf(BindingContext.INDEXED_LVALUE_GET, BindingContext.INDEXED_LVALUE_SET).forEach { slice -> context[slice, at]?.let { use(at, it.resultingDescriptor) } }
        }
        if (at !is KtReferenceExpression || PsiTreeUtil.getParentOfType(at, KtImportDirective::class.java, KtPackageDirective::class.java) != null || at is KtLabelReferenceExpression || at is KtInstanceExpressionWithLabel || at.parent is KtInstanceExpressionWithLabel) return@forEach
        val target = context[BindingContext.REFERENCE_TARGET, at]
        // `item.name = "a"` in Kotlin calls `setName` in Java.
        val set = (at.parent as? KtBinaryExpression ?: at.parent?.parent as? KtBinaryExpression)?.takeIf { it.operationToken in KtTokens.ALL_ASSIGNMENTS && PsiTreeUtil.isAncestor(it.left, at, false) && (it.left === at || (it.left as? KtQualifiedExpression)?.selectorExpression === at) }
        if (target is SyntheticJavaPropertyDescriptor && set != null) { target.setMethod?.let { use(at, it) }; if (set.operationToken != KtTokens.EQ) use(at, target.getMethod) }
        else if (target != null) use(at, target)
        else if (at is KtNameReferenceExpression) { unknown++; if (args.size > 2) System.err.println("undecided\t${path(file)}\t${at.text}") }
    }
    // The Java next to it, where it uses Kotlin. Java that uses Java has a judge of its own.
    val java = names.filter { it.endsWith(".java") }.mapNotNull { name -> environment.findLocalFile(File(root, name).path)?.let { PsiManager.getInstance(environment.project).findFile(it) } }
    for (file in java) PsiTreeUtil.collectElementsOfType(file, PsiJavaCodeReferenceElement::class.java).forEach { at ->
        if (PsiTreeUtil.getParentOfType(at, PsiImportStatementBase::class.java, PsiPackageStatement::class.java) != null) return@forEach
        val target = (runCatching { at.resolve() }.getOrNull())?.unwrapped as? KtElement ?: return@forEach; val from = around(at) ?: return@forEach
        if (isLocal(target)) return@forEach; val name = around(target) ?: return@forEach; val (a, b) = from.split("\t"); val (c, d) = name.split("\t"); found += "${path(at)}#$a\t$b\t${path(target)}#$c\t$d"
    }
    names.forEach { println("read\t$it") }; found.forEach(::println)
    System.err.println("${found.size} uses; $unknown names the compiler could not decide")
}
