/**
 * Deterministic GATE CS & IT Syllabus Classifier
 * Word-boundary ordered rules aligned with canonical taxonomy (DBMS, COA, etc.).
 * Classifies from question stem + options only (ignoring placeholder explanations).
 */

const PLACEHOLDER_EXPLANATIONS = new Set([
  'explanation not available yet.',
  'explanation not available yet',
  'n/a',
]);

const C_CONTROL_KEYWORDS = new Set([
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'return',
  'sizeof',
  'typeof',
  'alignof',
  'main',
]);

/**
 * Detects whether a C/C++-style code snippet contains a genuinely recursive function
 * (i.e. a defined function calling itself within its own brace-delimited body).
 */
export function isRecursiveCCode(text) {
  if (!text || typeof text !== 'string') return false;

  const fnDefRegex =
    /(?:^|[\s;{}])(?:(?:static|inline|extern|const|unsigned|signed|long|short|struct\s+[a-zA-Z_]\w*)\s+)*(?:int|void|char|float|double|long|short|bool|node|struct\s+[a-zA-Z_]\w*)\s*\*?\s*([a-zA-Z_]\w*)\s*\([^;{}]*\)\s*\{/g;

  let match;
  while ((match = fnDefRegex.exec(text)) !== null) {
    const fnName = match[1];
    if (!fnName || C_CONTROL_KEYWORDS.has(fnName.toLowerCase())) continue;

    const openBraceIdx = match.index + match[0].length - 1;
    let depth = 0;
    let closeBraceIdx = -1;
    for (let i = openBraceIdx; i < text.length; i++) {
      const ch = text[i];
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          closeBraceIdx = i;
          break;
        }
      }
    }

    if (closeBraceIdx === -1) continue;
    const body = text.slice(openBraceIdx + 1, closeBraceIdx);
    const selfCallRegex = new RegExp(`\\b${fnName}\\s*\\(`);
    if (selfCallRegex.test(body)) {
      return true;
    }
  }

  return false;
}

/**
 * Ordered word-boundary rules:
 * - OS before Computer Networks (so "page frame" / "context switch" / "round robin" stay in OS)
 * - Compiler Design before TOC & Digital Logic (so SDT / LL/LR / parse trees stay in Compiler Design)
 * - Canonical "DBMS" (never "Databases")
 * - Data Structures before Algorithms (so tree/heap/linked-list C code stays in DS)
 * - Programming after concept-specific CS domains (so OS/DS/DM questions with C/structures aren't hijacked)
 */
const SUBJECT_RULES = [
  {
    subject: 'Operating Systems',
    defaultTopic: 'Process Management & Synchronization',
    fallbackConcepts: ['processes and threads', 'cpu scheduling', 'memory management'],
    matcher: (text) =>
      /\b(?:operating systems?|round[\s-]+robin|context switch(?:es|ing)?|cpu scheduling|process scheduling|process state transitions?|disk scheduling|turnaround time|waiting time|time quantum|deadlocks?|banker(?:'|’)?s algorithm|semaphores?|mutex(?:es)?|critical section|fork\s*\(\s*\)|blocking system call|system calls?|virtual memory|demand paging|page faults?|page tables?|page replacements?|page frames?|physical page frames?|swap space|lru|thrashing|tlb|translation lookaside|belady|starvation|inodes?|files?\s+systems?|contiguous allocation|linked allocation|seek time|rotational latency|hard disks?|sectors per track|user mode|kernel mode|threads?)\b/.test(
        text
      ) || /\bfcfs\b|\bsstf\b|\bc-scan\b/.test(text),
    subtopics: [
      { topic: 'CPU Scheduling', regex: /\b(?:round[\s-]+robin|cpu scheduling|process scheduling|turnaround time|waiting time|time quantum|context switch(?:es|ing)?|starvation|fcfs|shortest job first)\b/ },
      { topic: 'Virtual Memory & Paging', regex: /\b(?:virtual memory|demand paging|page faults?|page tables?|page replacements?|page frames?|physical page frames?|swap space|lru|tlb|thrashing|belady)\b/ },
      { topic: 'Process Synchronization & Deadlocks', regex: /\b(?:deadlocks?|banker(?:'|’)?s algorithm|semaphores?|mutex(?:es)?|critical section)\b/ },
      { topic: 'Disk Scheduling & File Systems', regex: /\b(?:disk scheduling|sstf|c-scan|inodes?|seek time|rotational latency|hard disks?|sectors per track)\b/ },
      { topic: 'Processes, Threads & System Calls', regex: /\b(?:threads?|fork\s*\(\s*\)|blocking system call|system calls?|user mode|kernel mode)\b/ },
    ],
    tags: [
      ['round robin', /\bround[\s-]+robin\b/],
      ['context switch', /\bcontext switch(?:es|ing)?\b/],
      ['cpu scheduling', /\b(?:cpu scheduling|process scheduling|time quantum|shortest job first)\b/],
      ['starvation', /\bstarvation\b/],
      ['demand paging', /\bdemand paging\b/],
      ['page replacement', /\b(?:page replacements?|lru|belady)\b/],
      ['virtual memory', /\b(?:virtual memory|page faults?|page tables?|tlb|swap space)\b/],
      ['deadlock', /\b(?:deadlocks?|banker(?:'|’)?s algorithm)\b/],
      ['synchronization', /\b(?:semaphores?|mutex(?:es)?|critical section)\b/],
      ['disk scheduling', /\b(?:disk scheduling|sstf|c-scan|seek time|rotational latency)\b/],
      ['system calls', /\b(?:blocking system call|system calls?|user mode|kernel mode|fork\s*\(\s*\))\b/],
      ['threads', /\bthreads?\b/],
      ['file systems', /\binodes?\b/],
    ],
  },
  {
    subject: 'Compiler Design',
    defaultTopic: 'Syntax Analysis & Parsing',
    fallbackConcepts: ['lexical analysis', 'parsing', 'syntax directed translation'],
    matcher: (text) =>
      /\b(?:compilers?|parsers?|parsing|augmented grammar|ll\s*\(\s*1\s*\)|lr\s*\(\s*0\s*\)|lr\s*\(\s*1\s*\)|slr\s*\(\s*1\s*\)|clr\s*\(\s*1\s*\)|lalr\s*\(\s*1\s*\)|first and follow|intermediate code|three[\s-]+address code|basic blocks?|control flow graphs?|dead code|l-attributed|s-attributed|syntax[\s-]+directed|lexical (?:analyzer|token|analysis)|lexers?|lexemes?|parse trees?|shift-reduce|handle pruning|symbol tables?|live (?:range|variables?)|register allocation|code optimization|static single assignment|ssa)\b/.test(
        text
      ),
    subtopics: [
      { topic: 'Syntax Directed Translation', regex: /\b(?:syntax[\s-]+directed|l-attributed|s-attributed|translation rules?)\b/ },
      { topic: 'Lexical Analysis', regex: /\b(?:lexical (?:analyzer|token|analysis)|lexers?|lexemes?)\b/ },
      { topic: 'Intermediate Code & Optimization', regex: /\b(?:intermediate code|three[\s-]+address code|basic blocks?|control flow graphs?|dead code|live (?:range|variables?)|register allocation|code optimization|ssa)\b/ },
      { topic: 'Parsing & Syntax Analysis', regex: /\b(?:parsers?|parsing|ll\s*\(\s*1\s*\)|lr\s*\(\s*[01]\s*\)|slr\s*\(\s*1\s*\)|clr\s*\(\s*1\s*\)|lalr\s*\(\s*1\s*\)|parse trees?|shift-reduce|handle pruning|first and follow)\b/ },
    ],
    tags: [
      ['syntax directed translation', /\b(?:syntax[\s-]+directed|l-attributed|s-attributed)\b/],
      ['lexical analysis', /\b(?:lexical (?:analyzer|token|analysis)|lexers?|lexemes?)\b/],
      ['ll/lr parsing', /\b(?:ll\s*\(\s*1\s*\)|lr\s*\(\s*[01]\s*\)|slr\s*\(\s*1\s*\)|clr\s*\(\s*1\s*\)|lalr\s*\(\s*1\s*\)|shift-reduce|parsers?|parsing)\b/],
      ['intermediate code generation', /\b(?:intermediate code|three[\s-]+address code)\b/],
      ['code optimization', /\b(?:dead code|basic blocks?|control flow graphs?|live (?:range|variables?)|code optimization|ssa)\b/],
      ['parse tree', /\bparse trees?\b/],
      ['symbol table', /\bsymbol tables?\b/],
    ],
  },
  {
    subject: 'Theory of Computation',
    defaultTopic: 'Automata & Formal Languages',
    fallbackConcepts: ['finite automata', 'regular languages', 'context-free grammars'],
    matcher: (text) =>
      /\b(?:regular expressions?|regular languages?|following languages|over the alphabet|dfas?|nfas?|finite(?:[\s-]+state)? automat(?:a|on)|context[\s-]+free (?:grammars?|languages?)|cfgs?|cfls?|pdas?|pushdown automat(?:a|on)|turing machines?|decidab(?:le|ility)|undecidab(?:le|ility)|semi-decidable|halting problem|pumping lemma|chomsky|recursively enumerable|recursive languages?|kleene|myhill[\s-]+nerode|rice(?:'|’)?s theorem|ambigu(?:ous|ity) grammar|productions?|non-terminals?|closure properties)\b/.test(
        text
      ),
    subtopics: [
      { topic: 'Finite Automata & Regular Languages', regex: /\b(?:regular expressions?|regular languages?|dfas?|nfas?|finite(?:[\s-]+state)? automat(?:a|on)|pumping lemma|myhill[\s-]+nerode|kleene)\b/ },
      { topic: 'Context-Free Grammars & PDA', regex: /\b(?:context[\s-]+free|cfgs?|cfls?|pdas?|pushdown automat(?:a|on)|ambigu(?:ous|ity) grammar|productions?|non-terminals?)\b/ },
      { topic: 'Turing Machines & Decidability', regex: /\b(?:turing machines?|decidab(?:le|ility)|undecidab(?:le|ility)|semi-decidable|halting problem|recursively enumerable|recursive languages?|rice(?:'|’)?s theorem)\b/ },
    ],
    tags: [
      ['finite automata', /\b(?:dfas?|nfas?|finite(?:[\s-]+state)? automat(?:a|on))\b/],
      ['regular expressions', /\bregular expressions?\b/],
      ['regular languages', /\b(?:regular languages?|myhill[\s-]+nerode|kleene)\b/],
      ['context-free grammar', /\b(?:context[\s-]+free grammars?|cfgs?|productions?|non-terminals?)\b/],
      ['context-free languages', /\b(?:context[\s-]+free languages?|cfls?)\b/],
      ['pushdown automata', /\b(?:pdas?|pushdown automat(?:a|on))\b/],
      ['turing machines', /\bturing machines?\b/],
      ['decidability', /\b(?:decidab(?:le|ility)|undecidab(?:le|ility)|halting problem|recursively enumerable|rice(?:'|’)?s theorem)\b/],
      ['pumping lemma', /\bpumping lemma\b/],
    ],
  },
  {
    subject: 'DBMS',
    defaultTopic: 'Relational Model & Queries',
    fallbackConcepts: ['sql', 'relational algebra', 'normalization'],
    matcher: (text) =>
      /\b(?:sql|dbms|databases?|transactions?|read-write schedule|relational (?:algebra|calculus|database|model|schema)|relations?\b.*\b(?:degree|arity|attributes?|tuples?|keys?)|two relations|functional dependenc(?:y|ies)|lossless(?:[\s-]+join)?|dependency preserv(?:ing|ation)|foreign keys?|primary keys?|candidate keys?|super[\s-]*keys?|normaliz(?:ation|ed)|normal forms?|1nf|2nf|3nf|bcnf|acid|concurrency control|conflict serializab(?:le|ility)|view serializab(?:le|ility)|serializab(?:le|ility)|precedence graph|recoverable schedule|strict schedule|cascadeless|two[\s-]+phase locking|2pl|timestamp ordering|deadlock prevention|b\+[\s-]*trees?|b-trees?|ordered file|block factor|indexing|query optimization|natural join|outer join|tuple relational|domain relational|entity[\s-]+relationship|er diagram|cardinality ratio)\b/.test(
        text
      ) || /\bselect\b[\s\S]{1,120}\bfrom\b/.test(text),
    subtopics: [
      { topic: 'SQL & Relational Algebra', regex: /\b(?:sql|relational (?:algebra|calculus)|natural join|outer join|tuple relational|domain relational)\b|\bselect\b[\s\S]{1,120}\bfrom\b/ },
      { topic: 'Functional Dependencies & Normalization', regex: /\b(?:functional dependenc(?:y|ies)|lossless|dependency preserv|candidate keys?|super[\s-]*keys?|normaliz|normal forms?|1nf|2nf|3nf|bcnf)\b/ },
      { topic: 'Transactions & Concurrency Control', regex: /\b(?:acid|concurrency control|serializab|precedence graph|recoverable schedule|strict schedule|cascadeless|two[\s-]+phase locking|2pl|timestamp ordering)\b/ },
      { topic: 'Indexing & File Organization', regex: /\b(?:b\+[\s-]*trees?|b-trees?|ordered file|block factor|indexing)\b/ },
      { topic: 'Relational Model & ER Design', regex: /\b(?:relational (?:database|model|schema)|primary keys?|foreign keys?|degree|arity|entity[\s-]+relationship|er diagram)\b/ },
    ],
    tags: [
      ['sql', /\bsql\b|\bselect\b[\s\S]{1,120}\bfrom\b/],
      ['relational algebra', /\brelational algebra\b/],
      ['normalization', /\b(?:normaliz|normal forms?|1nf|2nf|3nf|bcnf)\b/],
      ['functional dependencies', /\bfunctional dependenc(?:y|ies)\b/],
      ['candidate keys', /\b(?:candidate keys?|super[\s-]*keys?|primary keys?|foreign keys?)\b/],
      ['concurrency control', /\b(?:concurrency control|two[\s-]+phase locking|2pl|timestamp ordering|acid)\b/],
      ['serializability', /\b(?:serializab|precedence graph|recoverable schedule|cascadeless)\b/],
      ['b+ tree indexing', /\b(?:b\+[\s-]*trees?|b-trees?|ordered file|indexing)\b/],
      ['relational model', /\b(?:relational (?:database|model|schema)|degree|arity|tuples?)\b/],
      ['er modeling', /\b(?:entity[\s-]+relationship|er diagram)\b/],
    ],
  },
  {
    subject: 'Computer Networks',
    defaultTopic: 'Network Layer & Protocols',
    fallbackConcepts: ['ip addressing', 'routing protocols', 'tcp/udp'],
    matcher: (text) =>
      /\b(?:tcp|udp|ip address(?:es|ing)?|ipv4|ipv6|subnet(?:s|ting|ted| mask)?|cidr|forwarding table|routers?|routing|ospf|bgp|rip|distance vector|link state|ethernet|csma|aloha|sliding window|go-back-n|selective repeat|stop-and-wait|congestion control|flow control|dns|http|https|smtp|ftp|dhcp|nat|sockets?|osi|bandwidth-delay|propagation delay|transmission delay|round[\s-]+trip time|\brtt\b|crc|checksum|arp|mac address(?:es)?|datagrams?|point-to-point link|byte-stream transport|port numbers?|packets?|window size|aimd|slow start|tcp tahoe|tcp reno)\b/.test(
        text
      ),
    subtopics: [
      { topic: 'IP Addressing & Routing', regex: /\b(?:ip address(?:es|ing)?|ipv4|ipv6|subnet|cidr|forwarding table|routers?|routing|ospf|bgp|rip|distance vector|link state|nat|arp)\b/ },
      { topic: 'Transport Layer (TCP/UDP)', regex: /\b(?:tcp|udp|congestion control|byte-stream transport|port numbers?|aimd|slow start|sockets?|tcp tahoe|tcp reno)\b/ },
      { topic: 'Data Link & Error Control', regex: /\b(?:ethernet|csma|aloha|sliding window|go-back-n|selective repeat|stop-and-wait|flow control|crc|checksum|mac address(?:es)?|point-to-point link)\b/ },
      { topic: 'Application Layer Protocols', regex: /\b(?:dns|http|https|smtp|ftp|dhcp)\b/ },
    ],
    tags: [
      ['ip addressing', /\b(?:ip address(?:es|ing)?|ipv4|ipv6|subnet|cidr|forwarding table)\b/],
      ['routing protocols', /\b(?:routers?|routing|ospf|bgp|rip|distance vector|link state)\b/],
      ['tcp/udp', /\b(?:tcp|udp|byte-stream transport|port numbers?|sockets?)\b/],
      ['congestion control', /\b(?:congestion control|aimd|slow start|window size)\b/],
      ['flow control', /\b(?:flow control|sliding window|go-back-n|selective repeat|stop-and-wait)\b/],
      ['error control', /\b(?:crc|checksum)\b/],
      ['mac protocols', /\b(?:ethernet|csma|aloha|mac address(?:es)?)\b/],
      ['link delays', /\b(?:bandwidth-delay|propagation delay|transmission delay|round[\s-]+trip time|\brtt\b)\b/],
      ['application protocols', /\b(?:dns|http|https|smtp|ftp|dhcp)\b/],
    ],
  },
  {
    subject: 'Data Structures',
    defaultTopic: 'Trees & Abstract Data Types',
    fallbackConcepts: ['trees', 'heaps', 'linked lists'],
    matcher: (text) =>
      /\b(?:binary search trees?|bsts?|avl trees?|red-black trees?|binary trees?|full binary|complete binary|inorder|preorder|postorder|stacks?|queues?|circular queue|priority queues?|heaps?|min[\s-]*heaps?|max[\s-]*heaps?|heapif(?:y|ied|ying)|linked lists?|singly[\s-]+linked|doubly[\s-]+linked|slldel|dlldel|hash tables?|hashing|open addressing|linear probing|quadratic probing|chaining|load factor|disjoint set|union-find|trie|root node|leaf nodes?|height of (?:the )?tree|tree traversal)\b/.test(
        text
      ),
    subtopics: [
      { topic: 'Trees & Binary Search Trees', regex: /\b(?:binary search trees?|bsts?|avl trees?|red-black trees?|binary trees?|inorder|preorder|postorder|root node|leaf nodes?|height of (?:the )?tree|tree traversal)\b/ },
      { topic: 'Heaps & Priority Queues', regex: /\b(?:priority queues?|heaps?|min[\s-]*heaps?|max[\s-]*heaps?|heapify)\b/ },
      { topic: 'Linked Lists', regex: /\b(?:linked lists?|singly[\s-]+linked|doubly[\s-]+linked|slldel|dlldel)\b/ },
      { topic: 'Stacks & Queues', regex: /\b(?:stacks?|queues?|circular queue)\b/ },
      { topic: 'Hashing', regex: /\b(?:hash tables?|hashing|open addressing|linear probing|quadratic probing|chaining|load factor)\b/ },
    ],
    tags: [
      ['binary search trees', /\b(?:binary search trees?|bsts?)\b/],
      ['avl trees', /\bavl trees?\b/],
      ['binary trees', /\b(?:binary trees?|root node|leaf nodes?|height of (?:the )?tree)\b/],
      ['tree traversals', /\b(?:inorder|preorder|postorder|tree traversal)\b/],
      ['heaps', /\b(?:heaps?|min[\s-]*heaps?|max[\s-]*heaps?|heapify|priority queues?)\b/],
      ['linked lists', /\b(?:linked lists?|singly[\s-]+linked|doubly[\s-]+linked|slldel|dlldel)\b/],
      ['stacks and queues', /\b(?:stacks?|queues?|circular queue)\b/],
      ['hash tables', /\b(?:hash tables?|hashing|open addressing|linear probing|quadratic probing|chaining|load factor)\b/],
      ['union-find', /\b(?:disjoint set|union-find)\b/],
    ],
  },
  {
    subject: 'Algorithms',
    defaultTopic: 'Design & Analysis of Algorithms',
    fallbackConcepts: ['asymptotic analysis', 'algorithm design', 'complexity'],
    matcher: (text) =>
      /\b(?:recurrences?|master theorem|time complexit(?:y|ies)|space complexit(?:y|ies)|asymptotic|big-?o|divide and conquer|greedy|dynamic programming|knapsack|lcs|matrix chain|dijkstra|bellman-ford|floyd-warshall|kruskal|prim(?:'|’)?s?|binary search|merge sort|quick sort|heap sort|insertion sort|selection sort|bubble sort|radix sort|counting sort|topological sort|dfs|bfs|depth[\s-]+first|breadth[\s-]+first|minimum spanning trees?|\bmst\b|spanning trees?|shortest paths?|strongly connected|np-complete|np-hard|vertex cover|worst-case|best-case|average-case|amortized|pseudocode|huffman|inversions?)\b/.test(
        text
      ) || /[oθω]\s*\(\s*n/.test(text) || /∈\s*[oθω]\s*\(/.test(text),
    subtopics: [
      { topic: 'Asymptotic Analysis & Recurrences', regex: /\b(?:recurrences?|master theorem|time complexit|space complexit|asymptotic|big-?o|worst-case|best-case|amortized)\b|[oθω]\s*\(\s*n|∈\s*[oθω]\s*\(/ },
      { topic: 'Graph Algorithms', regex: /\b(?:dijkstra|bellman-ford|floyd-warshall|kruskal|prim(?:'|’)?s?|topological sort|dfs|bfs|depth[\s-]+first|breadth[\s-]+first|minimum spanning trees?|\bmst\b|spanning trees?|shortest paths?|strongly connected)\b/ },
      { topic: 'Sorting & Searching', regex: /\b(?:binary search|merge sort|quick sort|heap sort|insertion sort|selection sort|bubble sort|radix sort|counting sort|inversions?)\b/ },
      { topic: 'Dynamic Programming & Greedy', regex: /\b(?:dynamic programming|knapsack|lcs|matrix chain|greedy|huffman)\b/ },
      { topic: 'Complexity Classes', regex: /\b(?:np-complete|np-hard|vertex cover)\b/ },
    ],
    tags: [
      ['asymptotic analysis', /\b(?:asymptotic|big-?o|time complexit|space complexit)\b|[oθω]\s*\(\s*n|∈\s*[oθω]\s*\(/],
      ['recurrences', /\b(?:recurrences?|master theorem)\b/],
      ['dynamic programming', /\b(?:dynamic programming|knapsack|lcs|matrix chain)\b/],
      ['greedy algorithms', /\b(?:greedy|huffman)\b/],
      ['divide and conquer', /\bdivide and conquer\b/],
      ['shortest paths', /\b(?:shortest paths?|dijkstra|bellman-ford|floyd-warshall)\b/],
      ['spanning trees', /\b(?:minimum spanning trees?|\bmst\b|spanning trees?|kruskal|prim(?:'|’)?s?)\b/],
      ['graph traversal', /\b(?:dfs|bfs|depth[\s-]+first|breadth[\s-]+first|topological sort|strongly connected)\b/],
      ['sorting and searching', /\b(?:binary search|merge sort|quick sort|heap sort|insertion sort|selection sort|bubble sort|radix sort|counting sort)\b/],
      ['np-completeness', /\b(?:np-complete|np-hard|vertex cover)\b/],
      ['amortized analysis', /\bamortized\b/],
    ],
  },
  {
    subject: 'Computer Organization and Architecture',
    defaultTopic: 'Processor & Memory Organization',
    fallbackConcepts: ['pipelining', 'cache memory', 'memory hierarchy'],
    matcher: (text) =>
      /\b(?:caches?|pipelin(?:e|ed|ing)|instructions?|data hazards?|control hazards?|structural hazards?|branch prediction|direct[\s-]+mapped|set[\s-]+associative|fully[\s-]+associative|tag,\s*index|clock cycles?|\bcpi\b|\bmips\b|addressing modes?|\bdma\b|interrupts?|\balu\b|microprogram(?:med|ming)?|microarchitecture|registers?|memory hierarchy|hit ratio|hit rate|miss penalty|miss rate|little[\s-]+endian|big[\s-]+endian|ieee[\s-]*754|floating[\s-]+point|byte-addressable|word-addressable|write-back|write-through|stage delay|speedup|control unit|\brisc\b|\bcisc\b|execution time)\b/.test(
        text
      ),
    subtopics: [
      { topic: 'Cache Memory & Memory Hierarchy', regex: /\b(?:caches?|direct[\s-]+mapped|set[\s-]+associative|fully[\s-]+associative|tag,\s*index|memory hierarchy|hit ratio|hit rate|miss penalty|miss rate|byte-addressable|word-addressable|write-back|write-through)\b/ },
      { topic: 'Instruction Pipelining & Hazards', regex: /\b(?:pipelin(?:e|ed|ing)|data hazards?|control hazards?|structural hazards?|branch prediction|stage delay|speedup|\bcpi\b|clock cycles?)\b/ },
      { topic: 'Data Representation (IEEE-754)', regex: /\b(?:ieee[\s-]*754|floating[\s-]+point|little[\s-]+endian|big[\s-]+endian)\b/ },
      { topic: 'I/O & Interrupts', regex: /\b(?:dma|interrupts?)\b/ },
      { topic: 'Instructions & Microarchitecture', regex: /\b(?:instructions?|addressing modes?|alu|microprogram|microarchitecture|registers?|control unit|risc|cisc|execution time)\b/ },
    ],
    tags: [
      ['cache memory', /\b(?:caches?|direct[\s-]+mapped|set[\s-]+associative|fully[\s-]+associative|tag,\s*index|hit ratio|miss penalty|write-back|write-through)\b/],
      ['instruction pipelining', /\b(?:pipelin(?:e|ed|ing)|stage delay|speedup|hazards?|branch prediction)\b/],
      ['ieee-754', /\b(?:ieee[\s-]*754|floating[\s-]+point)\b/],
      ['endianness', /\b(?:little[\s-]+endian|big[\s-]+endian)\b/],
      ['addressing modes', /\baddressing modes?\b/],
      ['interrupts and dma', /\b(?:dma|interrupts?)\b/],
      ['memory organization', /\b(?:byte-addressable|word-addressable|memory hierarchy)\b/],
      ['cpu performance', /\b(?:cpi|clock cycles?|mips|execution time)\b/],
      ['alu and registers', /\b(?:alu|registers?|microprogram|control unit|risc|cisc)\b/],
    ],
  },
  {
    subject: 'Digital Logic',
    defaultTopic: 'Combinational & Sequential Circuits',
    fallbackConcepts: ['boolean algebra', 'combinational circuits', 'sequential circuits'],
    matcher: (text) =>
      /\b(?:k-?maps?|karnaugh|boolean (?:functions?|expressions?|variables?|algebra|digital circuit)|multiplexers?|\bmux\b|\bdemux\b|decoders?|encoders?|flip[\s-]*flops?|jk[\s-]*flip|sr[\s-]*flip|d[\s-]*flip|t[\s-]*flip|counters?|ripple carry|half[\s-]+adder|full[\s-]+adder|combinational circuits?|sequential (?:digital )?circuits?|finite state machines?|\bfsm\b|logic gates?|nand|nor|xor|xnor|(?:2|two)(?:'|’)?s complement|(?:1|one)(?:'|’)?s complement|radix[\s-]*\d+|minterms?|maxterms?|sum of products|product of sums|sop|pos|prime implicants?|signed magnitude|logic circuit diagram)\b/.test(
        text
      ) || /\bgates?\b[\s\S]{0,60}\bpropagation delay/.test(text),
    subtopics: [
      { topic: 'Sequential Circuits & Flip-Flops', regex: /\b(?:flip[\s-]*flops?|jk[\s-]*flip|sr[\s-]*flip|d[\s-]*flip|t[\s-]*flip|counters?|sequential (?:digital )?circuits?)\b/ },
      { topic: 'Combinational Circuits & Muxes', regex: /\b(?:multiplexers?|\bmux\b|\bdemux\b|decoders?|encoders?|ripple carry|half[\s-]+adder|full[\s-]+adder|combinational circuits?)\b/ },
      { topic: 'Boolean Algebra & K-Maps', regex: /\b(?:k-?maps?|karnaugh|boolean|minterms?|maxterms?|sum of products|product of sums|prime implicants?|logic gates?|nand|nor|xor|xnor)\b/ },
      { topic: 'Number Systems', regex: /\b(?:(?:2|two)(?:'|’)?s complement|(?:1|one)(?:'|’)?s complement|radix[\s-]*\d+|signed magnitude)\b/ },
    ],
    tags: [
      ['k-maps', /\b(?:k-?maps?|karnaugh|prime implicants?)\b/],
      ['boolean algebra', /\b(?:boolean|minterms?|maxterms?|sum of products|product of sums)\b/],
      ['multiplexers', /\b(?:multiplexers?|\bmux\b|\bdemux\b)\b/],
      ['flip-flops', /\b(?:flip[\s-]*flops?|jk[\s-]*flip|sr[\s-]*flip|d[\s-]*flip|t[\s-]*flip)\b/],
      ['counters', /\bcounters?\b/],
      ['logic gates', /\b(?:logic gates?|nand|nor|xor|xnor)\b/],
      ['number representation', /\b(?:(?:2|two)(?:'|’)?s complement|(?:1|one)(?:'|’)?s complement|radix[\s-]*\d+|signed magnitude)\b/],
      ['combinational circuits', /\b(?:combinational circuits?|decoders?|encoders?|half[\s-]+adder|full[\s-]+adder|ripple carry)\b/],
    ],
  },
  {
    subject: 'Programming',
    defaultTopic: 'Programming in C',
    fallbackConcepts: ['c syntax and semantics', 'pointers', 'arrays and control flow'],
    matcher: (text) =>
      /\b(?:c program(?:ming)?|c function|ansi-c|stdio\.h|printf|scanf|pointers?|typedef|sizeof|static int|void main|int main|call by (?:value|reference)|operator precedence|for loop|while loop|loop invariant|macros?|recursion|recursive function|struct)\b/.test(
        text
      ) || /#include\s*</.test(text) || /\b(?:char|int|float|double)\s*\*/.test(text),
    subtopics: [
      { topic: 'Functions & Recursion', regex: /\brecursion|recursive function\b/, check: (t) => isRecursiveCCode(t) },
      { topic: 'Pointers & Memory Management', regex: /\b(?:pointers?|malloc|calloc|free|sizeof)\b|\b(?:char|int|float|double)\s*\*/ },
      { topic: 'Arrays, Strings & Structures', regex: /\b(?:arrays?|strings?|struct|typedef)\b/ },
      { topic: 'Control Flow & Scoping', regex: /\b(?:for loop|while loop|loop invariant|static int|printf|scanf|c program|ansi-c)\b/ },
    ],
    tags: [
      ['pointers', /\b(?:pointers?|dereferenc)\b|\b(?:char|int|float|double)\s*\*/],
      ['functions and recursion', null, (t) => isRecursiveCCode(t)],
      ['arrays and structures', /\b(?:arrays?|struct|typedef)\b/],
      ['memory management', /\b(?:malloc|calloc|free|sizeof|static int)\b/],
      ['control flow', /\b(?:for loop|while loop|loop invariant|switch)\b/],
      ['parameter passing', /\bcall by (?:value|reference)\b/],
      ['standard i/o', /\b(?:printf|scanf|stdio\.h)\b/],
    ],
  },
  {
    subject: 'Discrete Mathematics',
    defaultTopic: 'Mathematical Logic & Combinatorics',
    fallbackConcepts: ['discrete structures', 'logic', 'combinatorics'],
    matcher: (text) =>
      /\b(?:propositional|predicate logic|tautolog(?:y|ies)|truth tables?|set theory|finite sets?|one-to-one|onto functions?|reflexive|symmetric|antisymmetric|transitive|equivalence relations?|partial orders?|posets?|lattices?|eulerian|hamiltonian|chromatic number|planar graphs?|isomorphi(?:sm|c)|group theory|group of integers|subgroups?|abelian|monoids?|semigroups?|combinatorics|permutations?|combinations?|generating functions?|pigeonhole|cliques?|bipartite|connected components?|simple,?\s*finite,?\s*undirected graph|undirected graphs?|directed graphs?|subgraphs?|conjecture about integers|quantifiers?|lucas sequence|recurrence relations?|identical balls|injective|surjective|bijective|cardinality|power sets?|degree of (?:a )?vertex)\b/.test(
        text
      ) || /[∀∃]/.test(text),
    subtopics: [
      { topic: 'Propositional & Predicate Logic', regex: /\b(?:propositional|predicate logic|tautolog|truth tables?|quantifiers?|conjecture about integers)\b|[∀∃]/ },
      { topic: 'Group Theory & Algebraic Structures', regex: /\b(?:group theory|group of integers|subgroups?|abelian|monoids?|semigroups?)\b/ },
      { topic: 'Sets, Relations & Posets', regex: /\b(?:set theory|reflexive|symmetric|antisymmetric|transitive|equivalence relations?|partial orders?|posets?|lattices?|injective|surjective|bijective|cardinality|power sets?)\b/ },
      { topic: 'Graph Theory', regex: /\b(?:eulerian|hamiltonian|chromatic number|planar graphs?|isomorphi|cliques?|bipartite|connected components?|undirected graphs?|directed graphs?|subgraphs?|degree of (?:a )?vertex)\b/ },
      { topic: 'Combinatorics & Recurrences', regex: /\b(?:combinatorics|permutations?|combinations?|generating functions?|pigeonhole|lucas sequence|recurrence relations?|identical balls)\b/ },
    ],
    tags: [
      ['predicate logic', /\b(?:propositional|predicate logic|tautolog|truth tables?|quantifiers?)\b|[∀∃]/],
      ['algebraic structures', /\b(?:group theory|group of integers|subgroups?|abelian|monoids?|semigroups?)\b/],
      ['relations and functions', /\b(?:reflexive|symmetric|antisymmetric|transitive|equivalence relations?|injective|surjective|bijective)\b/],
      ['posets and lattices', /\b(?:partial orders?|posets?|lattices?)\b/],
      ['graph theory', /\b(?:eulerian|hamiltonian|chromatic number|planar graphs?|isomorphi|cliques?|bipartite|undirected graphs?|directed graphs?)\b/],
      ['combinatorics', /\b(?:combinatorics|permutations?|combinations?|generating functions?|pigeonhole|identical balls)\b/],
      ['recurrence relations', /\b(?:lucas sequence|recurrence relations?)\b/],
    ],
  },
  {
    subject: 'Engineering Mathematics',
    defaultTopic: 'Linear Algebra & Probability',
    fallbackConcepts: ['linear algebra', 'calculus', 'probability'],
    matcher: (text) =>
      /\b(?:eigenvalues?|eigenvectors?|matrix|matrices|determinants?|det\s*\(|rank of (?:the )?matrix|system of linear equations|linearly independent|orthogonal|vector spaces?|calculus|definite integrals?|indefinite integrals?|maxima|minima|local minimum|local maximum|global minimum|global maximum|limits?|derivatives?|partial derivatives?|vector calculus|gradient|divergence|curl|taylor series|probability|prob\s*\(|conditional probability|bayes|random variables?|random experiment|fair coins?|dice|variance|normal distribution|poisson|binomial distribution|expectation|expected value|uniformly distributed|real-valued functions?|differentiable|continuous functions?)\b/.test(
        text
      ) || /∫/.test(text),
    subtopics: [
      { topic: 'Linear Algebra', regex: /\b(?:eigenvalues?|eigenvectors?|matrix|matrices|determinants?|det\s*\(|rank of (?:the )?matrix|system of linear equations|linearly independent|orthogonal|vector spaces?)\b/ },
      { topic: 'Probability & Statistics', regex: /\b(?:probability|prob\s*\(|conditional probability|bayes|random variables?|random experiment|fair coins?|dice|variance|normal distribution|poisson|binomial distribution|expectation|expected value|uniformly distributed)\b/ },
      { topic: 'Calculus', regex: /\b(?:calculus|definite integrals?|indefinite integrals?|maxima|minima|local minimum|local maximum|limits?|derivatives?|partial derivatives?|taylor series|real-valued functions?|differentiable|continuous functions?)\b|∫/ },
    ],
    tags: [
      ['eigenvalues and eigenvectors', /\b(?:eigenvalues?|eigenvectors?)\b/],
      ['matrices and determinants', /\b(?:matrix|matrices|determinants?|det\s*\(|rank of (?:the )?matrix)\b/],
      ['linear equations', /\b(?:system of linear equations|linearly independent|orthogonal|vector spaces?)\b/],
      ['probability', /\b(?:probability|prob\s*\(|conditional probability|bayes|fair coins?|dice|random experiment)\b/],
      ['random variables', /\b(?:random variables?|variance|normal distribution|poisson|binomial distribution|expectation|expected value|uniformly distributed)\b/],
      ['calculus', /\b(?:calculus|definite integrals?|indefinite integrals?|limits?|derivatives?|partial derivatives?|taylor series|differentiable)\b|∫/],
      ['extrema', /\b(?:maxima|minima|local minimum|local maximum|global minimum|global maximum)\b/],
    ],
  },
];

function buildClassificationText(q) {
  const parts = [q?.question || ''];
  if (Array.isArray(q?.options)) {
    for (const o of q.options) {
      if (o?.text) parts.push(o.text);
    }
  }
  const exp = typeof q?.explanation === 'string' ? q.explanation.trim() : '';
  if (exp && !PLACEHOLDER_EXPLANATIONS.has(exp.toLowerCase())) {
    parts.push(exp);
  }
  return parts.join(' ').toLowerCase();
}

function deriveTopicAndConcepts(rule, text, rawText) {
  let topic = rule.defaultTopic;
  if (Array.isArray(rule.subtopics)) {
    for (const sub of rule.subtopics) {
      if (typeof sub.check === 'function') {
        if (sub.check(rawText)) {
          topic = sub.topic;
          break;
        }
      } else if (sub.regex && sub.regex.test(text)) {
        topic = sub.topic;
        break;
      }
    }
  }

  const concepts = [];
  if (Array.isArray(rule.tags)) {
    for (const [label, regex, checkFn] of rule.tags) {
      const matched = typeof checkFn === 'function' ? checkFn(rawText) : (regex && regex.test(text));
      if (matched) concepts.push(label);
    }
  }

  return {
    topic,
    concepts: concepts.length > 0 ? concepts : [...rule.fallbackConcepts],
  };
}

export function classifyGateQuestion(q) {
  const difficulty = q?.marks === 2 ? 'Hard' : q?.marks === 1 ? 'Medium' : 'Medium';

  if (!q) {
    return {
      subject: 'Algorithms',
      topic: 'Design & Analysis of Algorithms',
      concepts: ['algorithms'],
      difficulty,
    };
  }

  if (q.section === 'GA') {
    return {
      subject: 'General Aptitude',
      topic: 'General Aptitude',
      concepts: ['verbal ability', 'numerical ability'],
      difficulty,
    };
  }

  const rawText = [
    q.question || '',
    ...(Array.isArray(q.options) ? q.options.map((o) => o?.text || '') : []),
  ].join(' ');
  const text = buildClassificationText(q);

  for (const rule of SUBJECT_RULES) {
    if (rule.matcher(text, q)) {
      const { topic, concepts } = deriveTopicAndConcepts(rule, text, rawText);
      return {
        subject: rule.subject,
        topic,
        concepts,
        difficulty,
      };
    }
  }

  return {
    subject: 'Algorithms',
    topic: 'Design & Analysis of Algorithms',
    concepts: ['algorithms', 'problem solving'],
    difficulty,
  };
}
