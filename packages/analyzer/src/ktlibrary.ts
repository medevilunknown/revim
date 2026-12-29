/** What the best-known parts of the Kotlin and Java libraries give back, as Kotlin. Only what carries a type of the project onwards has to be here. */
const LISTS = (type: string, self: string) => `
fun <T> ${type}<T>.filter(predicate: (T) -> Boolean): ${self}<T>
fun <T> ${type}<T>.filterNot(predicate: (T) -> Boolean): ${self}<T>
fun <T> ${type}<T>.filterIndexed(predicate: (Int, T) -> Boolean): ${self}<T>
fun <T> ${type}<T?>.filterNotNull(): ${self}<T>
fun <R> ${type}<*>.filterIsInstance(): ${self}<R>
fun <R> ${type}<*>.filterIsInstance(klass: Class<R>): ${self}<R>
fun <T, R> ${type}<T>.map(transform: (T) -> R): ${self}<R>
fun <T, R> ${type}<T>.mapNotNull(transform: (T) -> R?): ${self}<R>
fun <T, R> ${type}<T>.mapIndexed(transform: (Int, T) -> R): ${self}<R>
fun <T, R> ${type}<T>.mapIndexedNotNull(transform: (Int, T) -> R): ${self}<R>
fun <T, R> ${type}<T>.flatMap(transform: (T) -> Iterable<R>): ${self}<R>
fun <T> ${type}<Iterable<T>>.flatten(): ${self}<T>
fun <T> ${type}<T>.onEach(action: (T) -> Unit): ${self}<T>
fun <T> ${type}<T>.sorted(): ${self}<T>
fun <T> ${type}<T>.sortedDescending(): ${self}<T>
fun <T, R> ${type}<T>.sortedBy(selector: (T) -> R?): ${self}<T>
fun <T, R> ${type}<T>.sortedByDescending(selector: (T) -> R?): ${self}<T>
fun <T> ${type}<T>.sortedWith(comparator: Comparator<T>): ${self}<T>
fun <T> ${type}<T>.distinct(): ${self}<T>
fun <T, K> ${type}<T>.distinctBy(selector: (T) -> K): ${self}<T>
fun <T> ${type}<T>.take(n: Int): ${self}<T>
fun <T> ${type}<T>.drop(n: Int): ${self}<T>
fun <T> ${type}<T>.takeWhile(predicate: (T) -> Boolean): ${self}<T>
fun <T> ${type}<T>.dropWhile(predicate: (T) -> Boolean): ${self}<T>
fun <T> ${type}<T>.reversed(): ${self}<T>
fun <T> ${type}<T>.shuffled(): ${self}<T>
fun <T> ${type}<T>.minus(element: T): ${self}<T>
fun <T> ${type}<T>.minus(elements: Iterable<T>): ${self}<T>
fun <T> ${type}<T>.plus(elements: Iterable<T>): ${self}<T>
fun <T> ${type}<T>.plus(element: T): ${self}<T>
fun <T, R> ${type}<T>.zip(other: Iterable<R>): ${self}<Pair<T, R>>
fun <T, R, V> ${type}<T>.zip(other: Iterable<R>, transform: (a: T, b: R) -> V): ${self}<V>
fun <T> ${type}<T>.zipWithNext(): ${self}<Pair<T, T>>
fun <T, R> ${type}<T>.zipWithNext(transform: (a: T, b: T) -> R): ${self}<R>
fun <T> ${type}<T>.chunked(size: Int): ${self}<List<T>>
fun <T> ${type}<T>.windowed(size: Int, step: Int = 1, partialWindows: Boolean = false): ${self}<List<T>>
fun <T> ${type}<T>.withIndex(): ${self}<IndexedValue<T>>
fun <T> ${type}<T?>.requireNoNulls(): ${self}<T>
fun <T, R> ${type}<T>.runningFold(initial: R, operation: (acc: R, T) -> R): ${self}<R>
fun <T> ${type}<T>.forEach(action: (T) -> Unit): Unit
fun <T> ${type}<T>.forEachIndexed(action: (index: Int, T) -> Unit): Unit
${["first", "last", "single", "firstOrNull", "lastOrNull", "singleOrNull", "random", "randomOrNull", "min", "max", "minOrNull", "maxOrNull"].map(name => `fun <T> ${type}<T>.${name}(): T`).join("\n")}
${["first", "last", "single", "firstOrNull", "lastOrNull", "singleOrNull", "find", "findLast"].map(name => `fun <T> ${type}<T>.${name}(predicate: (T) -> Boolean): T`).join("\n")}
${["any", "all", "none"].map(name => `fun <T> ${type}<T>.${name}(predicate: (T) -> Boolean): Boolean`).join("\n")}
${["any", "none", "isEmpty", "isNotEmpty", "isNullOrEmpty"].map(name => `fun <T> ${type}<T>.${name}(): Boolean`).join("\n")}
${["count", "indexOfFirst", "indexOfLast"].map(name => `fun <T> ${type}<T>.${name}(predicate: (T) -> Boolean): Int`).join("\n")}
fun <T> ${type}<T>.count(): Int
fun <T> ${type}<T>.indexOf(element: T): Int
fun <T> ${type}<T>.contains(element: T): Boolean
fun <T, R> ${type}<T>.firstNotNullOf(transform: (T) -> R?): R
fun <T, R> ${type}<T>.firstNotNullOfOrNull(transform: (T) -> R?): R
${["minBy", "maxBy", "minByOrNull", "maxByOrNull"].map(name => `fun <T, R> ${type}<T>.${name}(selector: (T) -> R): T`).join("\n")}
${["minOf", "maxOf", "minOfOrNull", "maxOfOrNull", "sumOf"].map(name => `fun <T, R> ${type}<T>.${name}(selector: (T) -> R): R`).join("\n")}
fun <T> ${type}<T>.maxWithOrNull(comparator: Comparator<T>): T
fun <T> ${type}<T>.minWithOrNull(comparator: Comparator<T>): T
fun <T> ${type}<T>.sumBy(selector: (T) -> Int): Int
fun <T> ${type}<T>.sum(): T
fun <T, R> ${type}<T>.fold(initial: R, operation: (acc: R, T) -> R): R
fun <T, R> ${type}<T>.foldRight(initial: R, operation: (T, acc: R) -> R): R
fun <T, R> ${type}<T>.foldIndexed(initial: R, operation: (index: Int, acc: R, T) -> R): R
fun <S, T : S> ${type}<T>.reduce(operation: (acc: S, T) -> S): S
fun <S, T : S> ${type}<T>.reduceOrNull(operation: (acc: S, T) -> S): S
fun <T, K> ${type}<T>.groupBy(keySelector: (T) -> K): Map<K, List<T>>
fun <T, K, V> ${type}<T>.groupBy(keySelector: (T) -> K, valueTransform: (T) -> V): Map<K, List<V>>
fun <T, K, V> ${type}<T>.associate(transform: (T) -> Pair<K, V>): Map<K, V>
fun <T, K> ${type}<T>.associateBy(keySelector: (T) -> K): Map<K, T>
fun <T, K, V> ${type}<T>.associateBy(keySelector: (T) -> K, valueTransform: (T) -> V): Map<K, V>
fun <K, V> ${type}<K>.associateWith(valueSelector: (K) -> V): Map<K, V>
fun <T> ${type}<T>.partition(predicate: (T) -> Boolean): Pair<List<T>, List<T>>
fun <T, R> ${type}<Pair<T, R>>.unzip(): Pair<List<T>, List<R>>
fun <K, V> ${type}<Pair<K, V>>.toMap(): Map<K, V>
fun <T, M> ${type}<T>.toMap(destination: M): M
${["filterTo", "filterNotTo"].map(name => `fun <T, C> ${type}<T>.${name}(destination: C, predicate: (T) -> Boolean): C`).join("\n")}
${["mapTo", "mapNotNullTo", "flatMapTo", "associateTo"].map(name => `fun <T, R, C> ${type}<T>.${name}(destination: C, transform: (T) -> R): C`).join("\n")}
fun <T, K, C> ${type}<T>.associateByTo(destination: C, transform: (T) -> K): C
fun <T, K, C> ${type}<T>.associateWithTo(destination: C, transform: (T) -> K): C
fun <T, C> ${type}<T>.toCollection(destination: C): C
fun <T> ${type}<T>.toList(): List<T>
fun <T> ${type}<T>.toMutableList(): MutableList<T>
fun <T> ${type}<T>.toSet(): Set<T>
fun <T> ${type}<T>.toMutableSet(): MutableSet<T>
fun <T> ${type}<T>.toHashSet(): MutableSet<T>
fun <T> ${type}<T>.toSortedSet(): MutableSet<T>
fun <T> ${type}<T>.toTypedArray(): Array<T>
fun <T> ${type}<T>.asSequence(): Sequence<T>
fun <T> ${type}<T>.asIterable(): Iterable<T>
fun <T> ${type}<T>.joinToString(separator: CharSequence = "", prefix: CharSequence = "", postfix: CharSequence = "", limit: Int = 1, truncated: CharSequence = "", transform: (T) -> CharSequence = null): String
fun <T, A> ${type}<T>.joinTo(buffer: A, separator: CharSequence = "", prefix: CharSequence = "", postfix: CharSequence = "", limit: Int = 1, truncated: CharSequence = "", transform: (T) -> CharSequence = null): A
`;
const NUMBERS = ["Byte", "Short", "Int", "Long", "Float", "Double"].map(name => `class ${name} : Number(), Comparable<${name}> { operator fun rangeTo(other: Any): Ranges<${name}>; operator fun rangeUntil(other: Any): Ranges<${name}>; operator fun compareTo(other: Any): Int; ${["plus", "minus", "times", "div", "rem"].map(own => `operator fun ${own}(other: Any): ${name}`).join("; ")}; ${["inc", "dec", "unaryMinus", "unaryPlus"].map(own => `operator fun ${own}(): ${name}`).join("; ")}; infix fun until(to: Any): Ranges<${name}>; infix fun downTo(to: Any): Ranges<${name}>; ${["and", "or", "xor", "shl", "shr", "ushr"].map(own => `infix fun ${own}(other: Any): ${name}`).join("; ")} }`).join("\n");

export const KOTLIN_LIBRARY = `package kotlin
open class Any { open fun equals(other: Any?): Boolean; open fun hashCode(): Int; open fun toString(): String }
class Nothing
object Unit
interface Comparable<T> { operator fun compareTo(other: T): Int }
interface Annotation
open class Number { fun toInt(): Int; fun toLong(): Long; fun toDouble(): Double; fun toFloat(): Float; fun toByte(): Byte; fun toShort(): Short; fun toChar(): Char }
${NUMBERS}
class UInt : Comparable<UInt>
class ULong : Comparable<ULong>
class Boolean : Comparable<Boolean> { operator fun not(): Boolean; infix fun and(other: Boolean): Boolean; infix fun or(other: Boolean): Boolean; infix fun xor(other: Boolean): Boolean }
class Char : Comparable<Char> { val code: Int; operator fun plus(other: Int): Char; operator fun minus(other: Any): Int; operator fun rangeTo(other: Char): Ranges<Char>; operator fun inc(): Char }
class Ranges<T> : Iterable<T> { val first: T; val last: T; infix fun step(step: Any): Ranges<T>; val start: T; val endInclusive: T; val step: T }
interface CharSequence { val length: Int; operator fun get(index: Int): Char; fun subSequence(startIndex: Int, endIndex: Int): CharSequence }
class String : CharSequence, Comparable<String> { operator fun plus(other: Any?): String }
class StringBuilder : CharSequence { fun append(value: Any?): StringBuilder; fun appendLine(value: Any? = null): StringBuilder; fun insert(index: Int, value: Any?): StringBuilder }
open class Throwable(message: String? = null, cause: Throwable? = null) { val message: String?; val cause: Throwable?; fun printStackTrace(); val stackTrace: Array<StackTraceElement>; val localizedMessage: String; fun initCause(cause: Throwable): Throwable }
open class Exception(message: Any? = null, cause: Throwable? = null) : Throwable()
open class Error(message: Any? = null, cause: Throwable? = null) : Throwable()
open class RuntimeException(message: Any? = null, cause: Throwable? = null) : Exception()
open class IllegalArgumentException(message: Any? = null, cause: Throwable? = null) : RuntimeException()
open class IllegalStateException(message: Any? = null, cause: Throwable? = null) : RuntimeException()
open class UnsupportedOperationException(message: Any? = null, cause: Throwable? = null) : RuntimeException()
open class NullPointerException(message: Any? = null) : RuntimeException()
open class IndexOutOfBoundsException(message: Any? = null) : RuntimeException()
open class NoSuchElementException(message: Any? = null) : RuntimeException()
open class ClassCastException(message: Any? = null) : RuntimeException()
open class NumberFormatException(message: Any? = null) : IllegalArgumentException()
open class ConcurrentModificationException(message: Any? = null) : RuntimeException()
open class AssertionError(message: Any? = null, cause: Throwable? = null) : Error()
open class Enum<E> : Comparable<E> { val name: String; val ordinal: Int; val declaringJavaClass: Class<E> }
data class Pair<A, B>(val first: A, val second: B) { fun toList(): List<Any> }
data class Triple<A, B, C>(val first: A, val second: B, val third: C)
infix fun <A, B> A.to(that: B): Pair<A, B>
data class IndexedValue<T>(val index: Int, val value: T)

interface Iterator<T> { operator fun next(): T; operator fun hasNext(): Boolean }
interface MutableIterator<T> : Iterator<T> { fun remove() }
interface ListIterator<T> : MutableIterator<T> { fun previous(): T; fun hasPrevious(): Boolean; fun add(element: T); fun set(element: T); fun nextIndex(): Int; fun previousIndex(): Int }
interface Iterable<T> { operator fun iterator(): Iterator<T>; fun stream(): Stream<T> }
interface Collection<T> : Iterable<T> { val size: Int; fun isEmpty(): Boolean; operator fun contains(element: T): Boolean; fun containsAll(elements: Collection<T>): Boolean; fun add(element: T): Boolean; fun addAll(elements: Collection<T>): Boolean; fun remove(element: T): Boolean; fun removeAll(elements: Collection<T>): Boolean; fun retainAll(elements: Collection<T>): Boolean; fun clear(); val indices: Ranges<Int>; fun removeIf(filter: (T) -> Boolean): Boolean }
interface List<T> : Collection<T> { operator fun get(index: Int): T; operator fun set(index: Int, element: T): T; fun add(index: Int, element: T); fun addAll(index: Int, elements: Collection<T>): Boolean; fun removeAt(index: Int): T; fun indexOf(element: T): Int; fun lastIndexOf(element: T): Int; fun subList(fromIndex: Int, toIndex: Int): List<T>; fun listIterator(index: Int = 0): ListIterator<T>; val lastIndex: Int; operator fun component1(): T; operator fun component2(): T; operator fun component3(): T; operator fun component4(): T; operator fun component5(): T; fun removeFirst(): T; fun removeLast(): T; fun asReversed(): List<T> }
interface Set<T> : Collection<T>
interface MutableIterable<T> : Iterable<T>
interface MutableCollection<T> : Collection<T>
interface MutableList<T> : List<T>, MutableCollection<T>
interface MutableSet<T> : Set<T>, MutableCollection<T>
interface Queue<T> : MutableCollection<T> { fun peek(): T; fun poll(): T; fun offer(element: T): Boolean; fun remove(): T; fun element(): T }
interface Deque<T> : Queue<T>, MutableList<T> { fun push(element: T); fun pop(): T; fun addFirst(element: T); fun addLast(element: T); fun peekFirst(): T; fun peekLast(): T; fun pollFirst(): T; fun pollLast(): T; fun getFirst(): T; fun getLast(): T; fun descendingIterator(): Iterator<T>; fun removeFirstOrNull(): T; fun removeLastOrNull(): T }
class ArrayList<T>(from: Any? = null) : MutableList<T>
class LinkedList<T>(from: Any? = null) : Deque<T>
class ArrayDeque<T>(from: Any? = null) : Deque<T>
class CopyOnWriteArrayList<T>(from: Any? = null) : MutableList<T>
class ConcurrentLinkedQueue<T>(from: Any? = null) : Deque<T>
class ConcurrentLinkedDeque<T>(from: Any? = null) : Deque<T>
class LinkedBlockingQueue<T>(from: Any? = null) : Deque<T>
class PriorityQueue<T>(from: Any? = null, order: Any? = null) : Queue<T>
class Stack<T> : MutableList<T> { fun push(element: T): T; fun pop(): T; fun peek(): T }
class HashSet<T>(from: Any? = null) : MutableSet<T>
class LinkedHashSet<T>(from: Any? = null) : MutableSet<T>
class CopyOnWriteArraySet<T>(from: Any? = null) : MutableSet<T>
class TreeSet<T>(from: Any? = null) : MutableSet<T>
class Array<T>(size: Int, init: (Int) -> T) : Iterable<T> { val size: Int; val indices: Ranges<Int>; val lastIndex: Int; operator fun get(index: Int): T; operator fun set(index: Int, value: T); fun clone(): Array<T>; fun copyOf(newSize: Int = 0): Array<T>; operator fun component1(): T; operator fun component2(): T; operator fun component3(): T }
${["Byte", "Short", "Int", "Long", "Float", "Double", "Char", "Boolean"].map(name => `class ${name}Array(size: Int, init: (Int) -> ${name} = null) : Iterable<${name}> { val size: Int; val indices: Ranges<Int>; val lastIndex: Int; operator fun get(index: Int): ${name}; operator fun set(index: Int, value: ${name}); fun copyOf(newSize: Int = 0): ${name}Array; fun copyOfRange(fromIndex: Int, toIndex: Int): ${name}Array }`).join("\n")}
interface Map<K, V> { operator fun get(key: K): V; operator fun set(key: K, value: V); val size: Int; val keys: MutableSet<K>; val values: MutableCollection<V>; val entries: MutableSet<MapEntry<K, V>>; fun containsKey(key: K): Boolean; operator fun contains(key: K): Boolean; fun containsValue(value: V): Boolean; fun isEmpty(): Boolean; fun getOrDefault(key: K, defaultValue: V): V; fun put(key: K, value: V): V; fun putAll(from: Any); fun putIfAbsent(key: K, value: V): V; fun remove(key: K): V; fun clear(); operator fun iterator(): Iterator<MapEntry<K, V>>; fun getValue(key: K): V; fun computeIfAbsent(key: K, make: (K) -> V): V; fun computeIfPresent(key: K, make: (K, V) -> V?): V; fun compute(key: K, make: (K, V?) -> V?): V; fun merge(key: K, value: V, join: (V, V) -> V?): V; interface Entry<K, V> { val key: K; val value: V } }
data class MapEntry<K, V>(val key: K, val value: V) : Map.Entry<K, V> { fun toPair(): Pair<K, V>; fun setValue(value: V): V }
interface MutableMap<K, V> : Map<K, V> { interface MutableEntry<K, V> : Map.Entry<K, V> }
class HashMap<K, V>(from: Any? = null, load: Any? = null) : MutableMap<K, V>
class LinkedHashMap<K, V>(from: Any? = null, load: Any? = null, order: Any? = null) : MutableMap<K, V>
class ConcurrentHashMap<K, V>(from: Any? = null) : MutableMap<K, V>
class TreeMap<K, V>(from: Any? = null) : MutableMap<K, V>
class WeakHashMap<K, V>(from: Any? = null) : MutableMap<K, V>
class IdentityHashMap<K, V>(from: Any? = null) : MutableMap<K, V>
class EnumMap<K, V>(from: Any? = null) : MutableMap<K, V>
interface Sequence<T> : Iterable<T>
interface Stream<T> { fun filter(test: (T) -> Boolean): Stream<T>; fun <R> map(turn: (T) -> R): Stream<R>; fun forEach(action: (T) -> Unit); fun <R> flatMap(turn: (T) -> Stream<R>): Stream<R>; fun anyMatch(test: (T) -> Boolean): Boolean; fun allMatch(test: (T) -> Boolean): Boolean; fun noneMatch(test: (T) -> Boolean): Boolean; fun findFirst(): Optional<T>; fun findAny(): Optional<T>; fun toList(): List<T>; fun sorted(order: Any? = null): Stream<T>; fun distinct(): Stream<T>; fun limit(n: Any): Stream<T>; fun count(): Long }
class Optional<T> { fun get(): T; fun isPresent(): Boolean; fun orElse(other: T?): T; fun orElseGet(other: () -> T): T; fun orElseThrow(other: Any? = null): T; fun <R> map(turn: (T) -> R): Optional<R>; fun filter(test: (T) -> Boolean): Optional<T>; fun ifPresent(action: (T) -> Unit) }
fun interface Comparator<T> { fun compare(a: T, b: T): Int }
fun interface Runnable { fun run() }
fun interface Callable<V> { fun call(): V }
fun interface Supplier<T> { fun get(): T }
fun interface Consumer<T> { fun accept(value: T) }
fun interface Function<T, R> { fun apply(value: T): R }
fun interface BiFunction<T, U, R> { fun apply(first: T, second: U): R }
fun interface BiConsumer<T, U> { fun accept(first: T, second: U) }
fun interface Predicate<T> { fun test(value: T): Boolean }
interface AutoCloseable { fun close() }
interface Closeable : AutoCloseable
class AtomicReference<T>(value: T) { fun get(): T; fun set(value: T); fun getAndSet(value: T): T; fun compareAndSet(expected: T, value: T): Boolean; fun updateAndGet(turn: (T) -> T): T; fun getAndUpdate(turn: (T) -> T): T }
class WeakReference<T>(value: T) { fun get(): T }
open class ThreadLocal<T> { fun get(): T; fun set(value: T); fun remove(); companion object { fun <T> withInitial(make: () -> T): ThreadLocal<T> } }
class Class<T> : Type { val simpleName: String; val name: String; val kotlin: KClass<T>; fun cast(value: Any?): T; val enumConstants: Array<T>; fun isInstance(value: Any?): Boolean; fun isAssignableFrom(other: Class<*>): Boolean; val superclass: Class<*>; val interfaces: Array<Class<*>>; val isEnum: Boolean; val isInterface: Boolean }
interface Type { val typeName: String }
interface ParameterizedType : Type { val rawType: Type; val ownerType: Type; val actualTypeArguments: Array<Type> }
interface GenericArrayType : Type { val genericComponentType: Type }
interface WildcardType : Type { val upperBounds: Array<Type>; val lowerBounds: Array<Type> }
interface TypeVariable<D> : Type { val name: String; val bounds: Array<Type>; val genericDeclaration: D }
class KClass<T> { val simpleName: String; val qualifiedName: String; val java: Class<T>; val javaObjectType: Class<T>; fun isInstance(value: Any?): Boolean; fun cast(value: Any?): T; val objectInstance: T; val sealedSubclasses: List<KClass<T>> }
interface KProperty<V> { val name: String }
interface Lazy<T> { val value: T; fun isInitialized(): Boolean }
fun interface ReadOnlyProperty<T, V> { operator fun getValue(thisRef: T, property: KProperty<*>): V }
interface ReadWriteProperty<T, V> { operator fun getValue(thisRef: T, property: KProperty<*>): V; operator fun setValue(thisRef: T, property: KProperty<*>, value: V) }
fun interface PropertyDelegateProvider<T, D> { operator fun provideDelegate(thisRef: T, property: KProperty<*>): D }
object Delegates { fun <T> notNull(): ReadWriteProperty<Any?, T>; fun <T> observable(initialValue: T, onChange: (KProperty<*>, T, T) -> Unit): ReadWriteProperty<Any?, T>; fun <T> vetoable(initialValue: T, onChange: (KProperty<*>, T, T) -> Boolean): ReadWriteProperty<Any?, T> }
class Result<T> { fun getOrNull(): T; fun getOrThrow(): T; fun exceptionOrNull(): Throwable; val isSuccess: Boolean; val isFailure: Boolean; companion object { fun <T> success(value: T): Result<T>; fun <T> failure(exception: Throwable): Result<T> } }
fun <T> Result<T>.getOrElse(onFailure: (Throwable) -> T): T
fun <T> Result<T>.getOrDefault(defaultValue: T): T
fun <T> Result<T>.onSuccess(action: (T) -> Unit): Result<T>
fun <T> Result<T>.onFailure(action: (Throwable) -> Unit): Result<T>
fun <T, R> Result<T>.map(transform: (T) -> R): Result<R>
fun <T, R> Result<T>.fold(onSuccess: (T) -> R, onFailure: (Throwable) -> R): R
fun <T> Result<T>.recover(transform: (Throwable) -> T): Result<T>

fun <T> lazy(initializer: () -> T): Lazy<T>
fun <T> lazy(mode: Any?, initializer: () -> T): Lazy<T>
operator fun <T> Lazy<T>.getValue(thisRef: Any?, property: KProperty<*>): T
operator fun <K, V> Map<K, V>.getValue(thisRef: Any?, property: KProperty<*>): V
operator fun <K, V> Map<K, V>.setValue(thisRef: Any?, property: KProperty<*>, value: V)
fun <T, R> T.let(block: (T) -> R): R
fun <T, R> T.run(block: T.() -> R): R
fun <R> run(block: () -> R): R
fun <T, R> with(receiver: T, block: T.() -> R): R
fun <T> T.apply(block: T.() -> Unit): T
fun <T> T.also(block: (T) -> Unit): T
fun <T> T.takeIf(predicate: (T) -> Boolean): T
fun <T> T.takeUnless(predicate: (T) -> Boolean): T
fun <T, R> T.use(block: (T) -> R): R
fun <T, R> T.runCatching(block: T.() -> R): Result<R>
fun <R> runCatching(block: () -> R): Result<R>
fun <R> synchronized(lock: Any?, block: () -> R): R
fun repeat(times: Int, action: (Int) -> Unit)
fun <T> requireNotNull(value: T?, lazyMessage: () -> Any = null): T
fun <T> checkNotNull(value: T?, lazyMessage: () -> Any = null): T
fun require(value: Boolean, lazyMessage: () -> Any = null)
fun check(value: Boolean, lazyMessage: () -> Any = null)
fun assert(value: Boolean, lazyMessage: () -> Any = null)
fun error(message: Any): Nothing
fun TODO(reason: String = ""): Nothing
fun print(message: Any? = null)
fun println(message: Any? = null)
val <T> T.javaClass: Class<T>
val <T> Class<T>.kotlin: KClass<T>
val <T> KClass<T>.java: Class<T>
fun <T> listOf(vararg elements: T): List<T>
fun <T> listOfNotNull(vararg elements: T?): List<T>
fun <T> mutableListOf(vararg elements: T): MutableList<T>
fun <T> arrayListOf(vararg elements: T): MutableList<T>
fun <T> emptyList(): List<T>
fun <T> List(size: Int, init: (index: Int) -> T): List<T>
fun <T> MutableList(size: Int, init: (index: Int) -> T): MutableList<T>
fun <T> buildList(builderAction: MutableList<T>.() -> Unit): List<T>
fun <T> buildList(capacity: Int, builderAction: MutableList<T>.() -> Unit): List<T>
fun <T> setOf(vararg elements: T): Set<T>
fun <T> setOfNotNull(vararg elements: T?): Set<T>
fun <T> mutableSetOf(vararg elements: T): MutableSet<T>
fun <T> hashSetOf(vararg elements: T): MutableSet<T>
fun <T> linkedSetOf(vararg elements: T): MutableSet<T>
fun <T> sortedSetOf(vararg elements: T): MutableSet<T>
fun <T> emptySet(): Set<T>
fun <T> buildSet(builderAction: MutableSet<T>.() -> Unit): Set<T>
${["mapOf", "mutableMapOf", "hashMapOf", "linkedMapOf", "sortedMapOf"].map(name => `fun <K, V> ${name}(vararg pairs: Pair<K, V>): MutableMap<K, V>`).join("\n")}
fun <K, V> emptyMap(): Map<K, V>
fun <K, V> buildMap(builderAction: MutableMap<K, V>.() -> Unit): Map<K, V>
fun <T> arrayOf(vararg elements: T): Array<T>
fun <T> emptyArray(): Array<T>
fun <T> arrayOfNulls(size: Int): Array<T>
fun <T> sequenceOf(vararg elements: T): Sequence<T>
fun <T> emptySequence(): Sequence<T>
interface SequenceScope<T> { fun yield(value: T); fun yieldAll(values: Any) }
fun <T> sequence(block: SequenceScope<T>.() -> Unit): Sequence<T>
fun <T> iterator(block: SequenceScope<T>.() -> Unit): Iterator<T>
fun <T> generateSequence(nextFunction: () -> T?): Sequence<T>
fun <T> generateSequence(seed: T?, nextFunction: (T) -> T?): Sequence<T>
fun <T> generateSequence(seedFunction: () -> T?, nextFunction: (T) -> T?): Sequence<T>
fun <T> Iterator<T>.asSequence(): Sequence<T>
fun <T> Iterator<T>.forEach(action: (T) -> Unit)
fun <T> Iterator<T>.withIndex(): Iterator<IndexedValue<T>>
fun <T, R> compareBy(selector: (T) -> R): Comparator<T>
fun <T> compareBy(vararg selectors: (T) -> Any?): Comparator<T>
fun <T, R> compareByDescending(selector: (T) -> R): Comparator<T>
fun <T, R> Comparator<T>.thenBy(selector: (T) -> R): Comparator<T>
fun <T, R> Comparator<T>.thenByDescending(selector: (T) -> R): Comparator<T>
fun <T> Comparator<T>.reversed(): Comparator<T>
fun <T> maxOf(a: T, vararg other: T): T
fun <T> minOf(a: T, vararg other: T): T
${LISTS("Iterable", "List")}
${LISTS("Sequence", "Sequence")}
fun <T> List<T>.getOrNull(index: Int): T
fun <T> List<T>.getOrElse(index: Int, defaultValue: (Int) -> T): T
fun <T> List<T>.elementAt(index: Int): T
fun <T> List<T>.takeLast(n: Int): List<T>
fun <T> List<T>.dropLast(n: Int): List<T>
fun <T> List<T>.takeLastWhile(predicate: (T) -> Boolean): List<T>
fun <T> List<T>.dropLastWhile(predicate: (T) -> Boolean): List<T>
fun <T> List<T>.slice(indices: Iterable<Int>): List<T>
fun <T> List<T>.binarySearchBy(key: Any?, fromIndex: Int = 0, toIndex: Int = 0, selector: (T) -> Any?): Int
fun <T, R> MutableList<T>.sortBy(selector: (T) -> R)
fun <T, R> MutableList<T>.sortByDescending(selector: (T) -> R)
fun <T> MutableList<T>.sortWith(comparator: Comparator<T>)
fun <T> MutableList<T>.replaceAll(operator: (T) -> T)
fun <T> Iterable<T>.removeAll(predicate: (T) -> Boolean): Boolean
fun <T> Iterable<T>.retainAll(predicate: (T) -> Boolean): Boolean
operator fun <T> MutableCollection<T>.plusAssign(element: T)
operator fun <T> MutableCollection<T>.plusAssign(elements: Iterable<T>)
operator fun <T> MutableCollection<T>.minusAssign(element: T)
operator fun <T> Set<T>.plus(element: T): Set<T>
operator fun <T> Set<T>.plus(elements: Iterable<T>): Set<T>
operator fun <T> Set<T>.minus(elements: Iterable<T>): Set<T>
infix fun <T> Iterable<T>.union(other: Iterable<T>): Set<T>
infix fun <T> Iterable<T>.intersect(other: Iterable<T>): Set<T>
infix fun <T> Iterable<T>.subtract(other: Iterable<T>): Set<T>
fun <C> C.ifEmpty(defaultValue: () -> C): C
fun <T> List<T>?.orEmpty(): List<T>
fun <T> Set<T>?.orEmpty(): Set<T>
fun <K, V> Map<K, V>?.orEmpty(): Map<K, V>
fun String?.orEmpty(): String
fun <K, V> Map<K, V>.forEach(action: (MapEntry<K, V>) -> Unit)
fun <K, V> Map<K, V>.forEach(action: (K, V) -> Unit)
fun <K, V> Map<K, V>.onEach(action: (MapEntry<K, V>) -> Unit): Map<K, V>
fun <K, V, R> Map<K, V>.map(transform: (MapEntry<K, V>) -> R): List<R>
fun <K, V, R> Map<K, V>.mapNotNull(transform: (MapEntry<K, V>) -> R?): List<R>
fun <K, V, R> Map<K, V>.flatMap(transform: (MapEntry<K, V>) -> Iterable<R>): List<R>
fun <K, V, R> Map<K, V>.mapValues(transform: (MapEntry<K, V>) -> R): Map<K, R>
fun <K, V, R> Map<K, V>.mapKeys(transform: (MapEntry<K, V>) -> R): Map<R, V>
fun <K, V> Map<K, V>.filter(predicate: (MapEntry<K, V>) -> Boolean): Map<K, V>
fun <K, V> Map<K, V>.filterNot(predicate: (MapEntry<K, V>) -> Boolean): Map<K, V>
fun <K, V> Map<K, V>.filterValues(predicate: (V) -> Boolean): Map<K, V>
fun <K, V> Map<K, V>.filterKeys(predicate: (K) -> Boolean): Map<K, V>
${["any", "all", "none"].map(name => `fun <K, V> Map<K, V>.${name}(predicate: (MapEntry<K, V>) -> Boolean): Boolean`).join("\n")}
fun <K, V> Map<K, V>.count(predicate: (MapEntry<K, V>) -> Boolean): Int
fun <K, V, R> Map<K, V>.firstNotNullOfOrNull(transform: (MapEntry<K, V>) -> R?): R
fun <K, V, R> Map<K, V>.maxByOrNull(selector: (MapEntry<K, V>) -> R): MapEntry<K, V>
fun <K, V, R> Map<K, V>.minByOrNull(selector: (MapEntry<K, V>) -> R): MapEntry<K, V>
fun <K, V> Map<K, V>.getOrElse(key: K, defaultValue: () -> V): V
fun <K, V> Map<K, V>.getOrPut(key: K, defaultValue: () -> V): V
fun <K, V> Map<K, V>.toList(): List<Pair<K, V>>
fun <K, V> Map<K, V>.toMap(): Map<K, V>
fun <K, V> Map<K, V>.toMutableMap(): MutableMap<K, V>
fun <K, V> Map<K, V>.toSortedMap(comparator: Any? = null): MutableMap<K, V>
fun <K, V> Map<K, V>.asSequence(): Sequence<MapEntry<K, V>>
fun <K, V> Map<K, V>.asIterable(): Iterable<MapEntry<K, V>>
fun <K, V> Map<K, V>.isNotEmpty(): Boolean
fun <K, V> Map<K, V>.isNullOrEmpty(): Boolean
fun <K, V> Map<K, V>.plus(pair: Any?): Map<K, V>
fun <K, V> Map<K, V>.minus(key: Any?): Map<K, V>
operator fun <K, V> MutableMap<K, V>.plusAssign(pair: Any?)
fun <K, V> MapEntry<K, V>.toPair(): Pair<K, V>
fun buildString(builderAction: StringBuilder.() -> Unit): String
fun buildString(capacity: Int, builderAction: StringBuilder.() -> Unit): String
${["trim", "trimIndent", "trimMargin", "trimEnd", "trimStart", "uppercase", "lowercase", "toUpperCase", "toLowerCase", "removePrefix", "removeSuffix", "removeSurrounding", "substring", "substringBefore", "substringAfter", "substringBeforeLast", "substringAfterLast", "replace", "replaceFirst", "take", "drop", "takeLast", "dropLast", "padStart", "padEnd", "repeat", "format", "reversed", "capitalize", "decapitalize", "prependIndent"].map(name => `fun CharSequence.${name}(vararg any: Any?): String`).join("\n")}
${["startsWith", "endsWith", "contains", "isEmpty", "isNotEmpty", "isBlank", "isNotBlank", "isNullOrEmpty", "isNullOrBlank", "matches", "equals"].map(name => `fun CharSequence?.${name}(vararg any: Any?): Boolean`).join("\n")}
fun CharSequence.split(vararg any: Any?): List<String>
fun CharSequence.lines(): List<String>
fun CharSequence.lineSequence(): Sequence<String>
fun CharSequence.toList(): List<Char>
fun CharSequence.toInt(): Int
fun CharSequence.toIntOrNull(): Int
fun CharSequence.indexOf(vararg any: Any?): Int
fun CharSequence.lastIndexOf(vararg any: Any?): Int
val CharSequence.indices: Ranges<Int>
val CharSequence.lastIndex: Int
operator fun CharSequence.iterator(): Iterator<Char>
fun CharSequence.first(): Char
fun CharSequence.last(): Char
fun <R> CharSequence.map(transform: (Char) -> R): List<R>
fun CharSequence.forEach(action: (Char) -> Unit)
fun CharSequence.filter(predicate: (Char) -> Boolean): String
fun CharSequence.replaceFirstChar(transform: (Char) -> Any): String
${["any", "all", "none"].map(name => `fun CharSequence.${name}(predicate: (Char) -> Boolean): Boolean`).join("\n")}
${["takeWhile", "dropWhile", "trimEnd", "trimStart", "trim", "takeLastWhile"].map(name => `fun CharSequence.${name}(predicate: (Char) -> Boolean): String`).join("\n")}
fun Any?.toString(): String
fun Any?.hashCode(): Int
fun <E> enumValues(): Array<E>
fun <E> enumValueOf(name: String): E
fun <E> enumEntries(): List<E>
fun <T> Array<T>.asList(): List<T>
fun <K, V> K.coerceAtLeast(minimum: K): K
fun <K, V> K.coerceAtMost(maximum: K): K
fun <K, V> K.coerceIn(minimum: K, maximum: K): K
class CoroutineScope
class Job
class Deferred<T> { fun await(): T }
fun <T> runBlocking(context: Any? = null, block: CoroutineScope.() -> T): T
fun <T> withContext(context: Any?, block: CoroutineScope.() -> T): T
fun <T> coroutineScope(block: CoroutineScope.() -> T): T
fun <T> supervisorScope(block: CoroutineScope.() -> T): T
fun CoroutineScope.launch(context: Any? = null, start: Any? = null, block: CoroutineScope.() -> Unit): Job
fun <T> CoroutineScope.async(context: Any? = null, start: Any? = null, block: CoroutineScope.() -> T): Deferred<T>
interface Flow<T> { fun collect(collector: (T) -> Unit) }
interface StateFlow<T> : Flow<T> { val value: T }
interface MutableStateFlow<T> : StateFlow<T> { var value: T }
fun <T> MutableStateFlow(value: T): MutableStateFlow<T>
fun <T> MutableStateFlow<T>.update(turn: (T) -> T)
fun <T> MutableStateFlow<T>.asStateFlow(): StateFlow<T>
fun <T, R> Flow<T>.map(transform: (T) -> R): Flow<R>
fun <T> Flow<T>.filter(predicate: (T) -> Boolean): Flow<T>
fun <T> Flow<T>.onEach(action: (T) -> Unit): Flow<T>
fun <T> Flow<T>.first(): T
`;
