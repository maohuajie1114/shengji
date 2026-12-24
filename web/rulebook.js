'use strict';
// Both pages use the same self-contained rulebook, including file:// offline review.
// Source: 双倍升级-游戏规则.md (a69fadea1025). Card examples use typeset suits.
(() => {
  const book=document.createElement('dialog');
  book.id='rulebook';
  book.setAttribute('aria-labelledby','ruleTitle');
  book.innerHTML=`
    <div class="rbHeader">
      <h2 id="ruleTitle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14"/></svg>游戏规则</h2>
      <div class="rbSearch">
        <input id="ruleSearch" type="search" maxlength="80" aria-label="搜索规则" placeholder="搜索规则，如抠底、甩错">
        <span role="status"></span>
        <button aria-label="上一处" title="上一处 (Shift + Enter)" disabled>↑</button>
        <button aria-label="下一处" title="下一处 (Enter)" disabled>↓</button>
      </div>
      <button class="rbClose" aria-label="关闭规则" title="关闭规则 (Esc)" autofocus>✕</button>
    </div>
    <div class="rbBody">
      <nav aria-label="规则目录"></nav>
      <label class="rbChapters">章节<select aria-label="选择规则章节"></select></label>
      <article aria-label="双倍升级规则正文" tabindex="0">
<section>
  <h3>规则速查</h3>
  <p>四人分成两方，固定搭档，双方从 3 开始升级。<strong>先升过 A 的一方赢得整场比赛。</strong> 恰好升到 A 时继续比赛。</p>
  <p>每局按抓分方的结算分判定胜负。抓分方得分不足 80 分，庄家方守庄并升级。抓分方达到 80 分即可上庄，达到 120 分开始升级。</p>
  <div class="rbQuick">
    <button data-topic="初始底牌归属">谁拿底牌</button>
    <button data-topic="有主时的连对示例">拖拉机怎么连</button>
    <button data-topic="跟牌顺序">跟牌先跟什么</button>
    <button data-topic="甩牌与破甩">甩错怎么罚</button>
    <button data-topic="抠底">抠底翻几倍</button>
    <button data-topic="胜负判定">几分升几级</button>
  </div>
</section>
<section>
  <h3>一、准备与座次</h3>
  <p>使用两副扑克牌，共 108 张。每人发 25 张，余下 8 张为初始底牌。</p>
  <p>相对而坐的两人互为对家，组成一方。每位玩家逆时针方向的下一位玩家称为其<strong>下家</strong>。庄家与其对家为庄家方，另外两人为抓分方。</p>
  <p>双方分别记录级别。本局庄家所在方的级别决定本局打几，该点数的所有牌称为<strong>级牌</strong>。例如，庄家方打 7，四种花色的 7 都是级牌。所有 2 始终为主牌，不作为级牌。</p>
  <p>四人依次各出一次牌称为<strong>一墩</strong>。每墩第一个出牌的人称为<strong>首家</strong>。四人打完手牌并结算称为<strong>一局</strong>，一场比赛可包含多局。</p>
</section>
<section>
  <h3>二、定庄与亮主</h3>
  <h4>首亮与加固</h4>
  <p>每局第一次亮牌称为<strong>首亮</strong>。发牌过程中就可以亮牌。首亮可用一张级牌或一对同花色的级牌，该花色成为最初的主花色。大王对、小王对不能首亮，在定主时只能用于反主或反底。</p>
  <p>在所亮的单张级牌仍有效时，原亮牌者可以补亮一张完全相同的级牌，称为<strong>加固</strong>。加固后按级牌对计算牌力。例如，亮出一张方块 7 后，再亮出另一张方块 7，其他花色的 7 对就不能反。</p>
  <h4>首局</h4>
  <p>四人都可以在发牌过程中抢亮 3。第一个亮出 3 的玩家坐庄。首局无人亮 3 时，重新发牌。</p>
  <h4>第二局及以后</h4>
  <p>先按上一局胜负确定应接庄者，再按以下顺序处理首亮。</p>
  <ol>
    <li>发牌过程中只有庄家可以首亮。庄家有级牌时必须亮牌，不能主动让给对家。</li>
    <li>等每人 25 张手牌全部发完，确认庄家没有级牌后，若对家有级牌，由对家代亮。庄家身份不变。</li>
    <li>两人都没有本局级牌时，由庄家的下家接庄。原抓分方成为庄家方，原庄家方成为抓分方，立即改用新庄家所在方的级别确定级牌。</li>
    <li>新庄家有新级牌时必须亮牌，没有时由其对家代亮。若两人都没有新级牌，则重新发牌。</li>
    <li><strong>重发后由刚接庄的新庄家继续坐庄</strong>，即这一轮最初庄家的下家。按新庄家所在方的级别，从新庄家开始重新检查亮牌条件。</li>
  </ol>
  <p>例如，座次按逆时针为甲、乙、丙、丁。甲丙方打 7，乙丁方打 9，甲原定坐庄。</p>
  <table>
    <tr><th>手牌情况</th><th>如何处理</th></tr>
    <tr><td>甲没有 7，手里有一对大王，丙有 7</td><td>丙代亮 7，甲仍坐庄。甲不能用王对首亮。</td></tr>
    <tr><td>甲、丙均没有 7，乙有 9</td><td>乙接庄，改打 9，由乙亮 9。</td></tr>
    <tr><td>甲、丙均没有 7，乙没有 9，丁有 9</td><td>乙接庄，丁代亮 9。即使乙有 7，也不能用 7 代替 9。</td></tr>
    <tr><td>甲、丙均没有 7，乙、丁均没有 9</td><td>重新发牌，乙仍坐庄打 9，先检查乙的新手牌。</td></tr>
  </table>
</section>
<section>
  <h3>三、反主、拿底与抢反底</h3>
  <h4>反主和反底的牌力</h4>
  <p>从首亮到亮牌阶段结束，用更强的牌压过当前亮牌称为<strong>反主</strong>。垫底后，以更强的牌争取重新拿底、垫底的机会称为<strong>反底</strong>。这两个阶段的亮牌按以下顺序比较。</p>
  <p><strong>大王对 &gt; 小王对 &gt; 级牌对（四种花色同级） &gt; 单张级牌</strong></p>
  <p>只有更强的牌才能反。不同花色的级牌对彼此等大，<strong>不能互反</strong>。级牌对反成后，以该对级牌的花色为主花色。小王对和大王对都可以直接反单张级牌，也可以反级牌对。<strong>王对反成后打无主</strong>，本局没有主花色。反主和反底均不改变庄家、级别和第一墩的领出者。</p>
  <p>例如，打 7 时根据当前已生效的亮牌判断能否反。</p>
  <table>
    <tr><th>当前生效的亮牌</th><th>尝试反的牌</th><th>判定</th></tr>
    <tr><td>方块 7 单张</td><td>红桃 7 对</td><td>可以，反成后红桃为主</td></tr>
    <tr><td>方块 7 对</td><td>红桃 7 对</td><td>不可以，级牌对同级</td></tr>
    <tr><td>任一花色的 7 单张或 7 对</td><td>小王对或大王对</td><td>可以，反成后打无主</td></tr>
    <tr><td>小王对</td><td>大王对</td><td>可以，仍打无主</td></tr>
    <tr><td>大王对</td><td>任意牌</td><td>不可以，已经最大</td></tr>
  </table>
  <h4>谁能反主，何时拿底</h4>
  <p>首亮后，<strong>四名玩家都可以反主</strong>，包括当前亮牌者及其对家。例如，甲先亮一张方块 7 后，可以自己用一对红桃 7 反主，甲的对家也有权反主。</p>
  <p>每人都发满 25 张且已有人首亮后，须让四名玩家都有机会对当前亮牌表态。有人加固或反主成功，就按新的亮牌继续。无人再反，才结束亮牌阶段、确定初始底牌归属。若亮出大王对，已无更强的牌，可以直接结束反主。取初始底牌须等发牌完成。</p>
  <h4>初始底牌归属</h4>
  <p>亮牌阶段结束时，看最后一次有效亮牌者属于哪一方。<strong>若属于庄家方，由庄家拿初始底牌。若属于抓分方，由最后反主成功的玩家本人拿初始底牌。</strong> 此规则只用于第一次拿底牌。</p>
  <table>
    <tr><th>亮牌阶段的结果</th><th>拿初始底牌者</th><th>领出第一墩者</th></tr>
    <tr><td>庄家首亮或反主，且无人再反成</td><td>庄家</td><td>庄家</td></tr>
    <tr><td>庄家的对家代亮，无人反成</td><td>庄家</td><td>庄家</td></tr>
    <tr><td>庄家的对家最后反主成功</td><td>庄家</td><td>庄家</td></tr>
    <tr><td>抓分方玩家最后反主成功</td><td>该抓分方玩家本人</td><td>庄家</td></tr>
  </table>
  <p>例如，甲坐庄，丙是甲的对家。甲亮单张方块 7，乙用红桃 7 对反主。此时丙手里有小王对，丙在哪个阶段亮出小王对，决定了谁拿底牌。</p>
  <ul>
    <li><strong>乙拿底前</strong>，丙用小王对反主成功且无人再反。最后亮牌者丙属于庄家方，甲拿初始底牌。</li>
    <li><strong>乙垫底后</strong>，丙用小王对抢反底成功。丙本人取走乙垫下的 8 张牌，重新垫底。</li>
  </ul>
  <p>两种情况下都改打无主，甲仍坐庄并领出第一墩。</p>
  <h4>垫底</h4>
  <p>每次拿底牌后，将 8 张底牌并入手牌，从 33 张牌中任选 8 张垫下，手中留 25 张。分牌、级牌、2、大小王和已亮出的牌都可垫底。即使把已亮出的牌垫下，已确定的主牌和反底须压过的牌力也不变。</p>
  <h4>抢反底</h4>
  <ol>
    <li>每次垫完底牌，四人均可抢反底，包括刚刚垫底的玩家。抢反底没有固定座次顺序。每轮须让四人都有机会表态，再确定胜出者。亮出大王对时可直接判定该玩家胜出。</li>
    <li>参加本轮抢反的牌必须大于本轮开始时已生效的亮牌。<strong>先比牌力，最大合法牌并列时，先亮者胜出。</strong> 先亮的较小牌不能压过后亮的较大牌。</li>
    <li>反底成功者本人取走当前 8 张底牌，重新垫下 8 张。按反成的牌重新定主。下一轮若要反底，须压过本轮胜出的亮牌。</li>
    <li>重垫后四人可继续抢反，直至无人反成。若当前已生效的是大王对，垫底后直接结束抢反底。由庄家领出第一墩。</li>
  </ol>
  <p>以下三个牌例说明同一轮抢反与下一轮再反的区别。</p>
  <table>
    <tr><th>本轮开始时的亮牌</th><th>本轮依次亮出的牌</th><th>结果</th></tr>
    <tr><td>单张方块 7</td><td>丙亮红桃 7 对，丁亮黑桃 7 对</td><td>两对都能压过单张且牌力相同，丙先亮，丙取底重垫，改为红桃主。</td></tr>
    <tr><td>单张方块 7</td><td>丙亮红桃 7 对，丁亮黑桃 7 对，乙亮小王对</td><td>乙的牌最大，只有乙取底重垫，改打无主。</td></tr>
    <tr><td>上一轮已生效的红桃 7 对</td><td>丁亮黑桃 7 对，无人亮王对</td><td>丁的级牌对不能反同级的级牌对。本轮无人反成，仍为红桃主，庄家领出第一墩。</td></tr>
  </table>
</section>
<section>
  <h3>四、主牌、副牌与牌型</h3>
  <p>主牌合为一门。除主牌以外的牌为副牌，副牌按牌面花色分门。亮牌时比较的是反主资格，出牌时按本节的牌序比大小。</p>
  <h4>有主花色</h4>
  <p>有主花色时，主牌从大到小排列如下。</p>
  <p><strong>大王 &gt; 小王 &gt; 主花色级牌 &gt; 其他花色级牌 &gt; 主花色 2 &gt; 其他花色 2 &gt; 主花色其余牌</strong></p>
  <p>非主花色的级牌称为副级牌，彼此等大。非主花色的 2 称为副 2，也彼此等大。<strong>副级牌和副 2 都是主牌。</strong></p>
  <p>主花色的其余牌和各门副牌均按 A、K、Q、J、10、9、8、7、6、5、4、3 从大到小排列，跳过本局的级牌。</p>
  <h4>无主</h4>
  <p>王对反成后，没有主花色。大王、小王、所有级牌和所有 2 仍是主牌，合为一门。其余牌按原花色分为四门副牌。主牌从大到小依次排列如下。</p>
  <p><strong>大王 &gt; 小王 &gt; 级牌 &gt; 2</strong></p>
  <p>四种花色的级牌同档，四种花色的 2 同档。每门副牌仍按 A 至 3 从大到小排列，跳过级牌。</p>
  <h4>单牌、对子和拖拉机</h4>
  <ul>
    <li><strong>单牌</strong>为任意一张牌。</li>
    <li><strong>对子</strong>由两张完全相同的牌组成。即使正在打 7，两张不同花色的 7 也不能组成对子。</li>
    <li><strong>拖拉机</strong>由同一门内牌序连续的两对或更多对子组成。2 参与连对，同档的两个对子不相邻。</li>
  </ul>
  <table>
    <tr><th>单牌</th><th>对子</th><th>拖拉机</th></tr>
    <tr><td><span class="rbCards" aria-label="方块 3"><b>♦3</b></span></td><td><span class="rbCards" aria-label="方块 10 对"><b>♦10</b><b>♦10</b></span></td><td><span class="rbCards" aria-label="红桃 44、55、66，假设这三个点数都不是级牌"><b>♥4</b><b>♥4</b><b>♥5</b><b>♥5</b><b>♥6</b><b>♥6</b></span></td></tr>
  </table>
  <p>图中的红桃 44、55、66 以 4、5、6 均非级牌为例。</p>
  <h4>有主时的连对示例</h4>
  <p>打 5、红桃为主时，主牌中从红桃 A 起的各档按从小到大排列如下。每项代表一对完全相同的牌，副 22、副 55 各任选一种非主花色。</p>
  <p><strong>红桃 AA → 副 22 → 红桃 22 → 副 55 → 红桃 55 → 小王对 → 大王对</strong></p>
  <table>
    <tr><th>组合</th><th>能否组成拖拉机</th><th>原因</th></tr>
    <tr><td>红桃 AA + 梅花 22</td><td>能</td><td>主花色 A 与副 2 相邻</td></tr>
    <tr><td>梅花 22 + 红桃 22</td><td>能</td><td>副 2 与主 2 相邻</td></tr>
    <tr><td>红桃 22 + 黑桃 55</td><td>能</td><td>主 2 与副级牌相邻</td></tr>
    <tr><td>黑桃 55 + 红桃 55</td><td>能</td><td>副级牌与主级牌相邻</td></tr>
    <tr><td>红桃 AA + 梅花 55</td><td>不能</td><td>中间隔着副 2 和主 2</td></tr>
    <tr><td>梅花 22 + 黑桃 22</td><td>不能</td><td>均为副 2，属于同一档</td></tr>
    <tr><td>黑桃 44 + 黑桃 66</td><td>能</td><td>黑桃 5 已归入主牌，副牌中 4 与 6 相邻</td></tr>
  </table>
  <h4>无主时的连对示例</h4>
  <p>打 7、无主时，四档主牌逐档相邻。以下每项代表两张完全相同的牌。</p>
  <p><strong>梅花 22 → 黑桃 77 → 小王对 → 大王对</strong></p>
  <p>任意相邻两档都能连，四档合起来也可构成八张拖拉机。梅花 22 和方块 22 同档，不能连。</p>
</section>
<section>
  <h3>五、出牌、跟牌与甩牌</h3>
  <h4>领出与分组</h4>
  <p>每局第一墩由庄家领出，其余玩家按逆时针顺序跟牌。以后每墩由上一墩的赢家本人领出。</p>
  <p>首家可出单张、对子或拖拉机，也可将同一门的多组牌一起甩出。首家可保留这一门的其他牌。</p>
  <p>首家选好要出的牌后，<strong>只对选出的牌自动分组</strong>。每次取出最长的拖拉机，直到余牌中不再有拖拉机。再把相同的牌组成对子，最后剩下的为单张。每张牌只能归入一组。分组结果只有一组时是普通领出，有多组时按甩牌处理。首家不能另行指定拆法。</p>
  <h4>甩牌与破甩</h4>
  <p>对首家甩出的每一组，分别检查另外三人各自的手牌，<strong>包括首家的对家</strong>。只要其中一人能用同门、同牌型的更大牌压过所甩的某一组，甩牌就失败。缺门者能用主牌杀牌，不影响甩牌是否成立。</p>
  <p>例如，打 7、红桃为主，甲甩梅花 4455 和 A。4455 自动算作一组两连对。乙的一对梅花 Q 可以压过单独的一对 4 或一对 5，却压不过两连对。如果另外三家都没有更大的梅花两连对，这手甩牌就成立。</p>
  <p>甩牌失败时，<strong>实际打出的牌与计罚的牌分开确定</strong>。</p>
  <ol>
    <li><strong>实际出牌</strong>。从所有能被压过的组中，选张数最少的一组。若有多组张数相同，选其中牌力最小的一组。首家只打出这一组，收回其余牌。其他三家按实际打出的牌跟牌。</li>
    <li><strong>计算罚分</strong>。所有能被压过的组均计罚，每张牌罚 5 分。同一组被多人压过也只计一次。庄家方甩错，给抓分方加分。抓分方甩错，从抓分方得分中扣除，保留负分。</li>
  </ol>
  <p>以下各例均打 7、红桃为主，互相独立。</p>
  <table>
    <tr><th>甲甩出的黑桃副牌</th><th>其他玩家能压过的组</th><th>甲实际出牌</th><th>罚分</th></tr>
    <tr><td>A、一对 9</td><td>只有对家丙的一对 J 能压过一对 9</td><td>一对 9，收回 A</td><td>2 × 5 = 10 分</td></tr>
    <tr><td>8、J、一对 9</td><td>乙有 A 和一对 Q。A 能分别压过 8 和 J，一对 Q 能压过一对 9</td><td>单张 8，收回 J 和一对 9</td><td>4 × 5 = 20 分</td></tr>
    <tr><td>一对 9、两连对 4455</td><td>乙有一对 A 和两连对 JJQQ，可分别压过两组</td><td>一对 9，收回 4455</td><td>6 × 5 = 30 分</td></tr>
  </table>
  <p>第一例中，若甲是抓分方且其余得分合计 5 分，最终得 −5 分，算大光。</p>
  <h4>跟牌顺序</h4>
  <p>跟牌人按首家实际打出的牌跟牌。甩牌失败时，按首家被强制打出的那一组跟。<strong>每人跟出的总张数必须与首家一致。</strong></p>
  <table>
    <tr><th>手牌情况</th><th>跟牌要求</th></tr>
    <tr><td>同门牌足够</td><td>全部跟同门牌，并按下面的顺序匹配牌型。</td></tr>
    <tr><td>有同门牌，但张数不足</td><td>必须全部跟出，再补足张数。这一手不能赢墩，即使补的是主牌也不能杀。</td></tr>
    <tr><td>完全没有首家所出的那一门</td><td>可以垫其他门的牌。若首家出副牌，也可按下文的要求用主牌杀。</td></tr>
  </table>
  <p>同门牌足够时，能完整匹配首家牌型就必须完整匹配。跟拖拉机时，按所需长度从长到短处理。用过的牌不重复计算。</p>
  <ol>
    <li><strong>先跟同长度的拖拉机</strong>。有同长度的必须跟，也可以从更长的拖拉机中取出所需长度。</li>
    <li><strong>跟不齐时优先跟短拖拉机</strong>。在所需张数内，先跟能跟出的最长连对。还有空间时继续跟短连对，再尽量跟足对子，最后用同门单张补齐。</li>
    <li><strong>对子要跟足</strong>。首家出牌中含有独立的对子，跟牌人有同门对子就必须跟，甩出一对加一单时也一样。</li>
  </ol>
  <p>打 5、红桃为主，首家出梅花 7788。下面各例互相独立。</p>
  <table>
    <tr><th>跟牌人手中的梅花副牌</th><th>必须怎样跟</th></tr>
    <tr><td>一对 9、一对 10、Q、K</td><td>有两连对，必须跟一对 9 和一对 10。</td></tr>
    <tr><td>99、QQ、J、K</td><td>没有两连对，必须跟 99、QQ。两对不相连，不能赢过首家的拖拉机。</td></tr>
    <tr><td>99、J</td><td>三张全部跟出，另补一张，不能杀。</td></tr>
    <tr><td>无</td><td>可垫四张牌，若要杀则须出四张主牌组成的两连对。</td></tr>
  </table>
  <p>梅花 2 和梅花 5 都是主牌，不计入梅花副牌的张数。</p>
  <p>另例，打 7、红桃为主，首家出梅花 334455。乙手中有梅花 88、99、JJ、KK 四对。乙没有三连对，但有两连对 8899，必须跟 8899，再加 JJ 或 KK。只跟 88、JJ、KK 三对不合法。</p>
  <h4>杀牌与判胜</h4>
  <p>同门同型时，单张比牌序，对子比对子的大小，同长度的拖拉机比最高一对的大小。牌力相同则先出者胜。合法跟出但不能匹配首家牌型的牌，以及垫出的其他门副牌，都不能赢墩。</p>
  <p>首家出副牌时，只有手里完全没有该门副牌的人可以杀牌。杀牌须全部使用主牌，张数与首家相同，并能完整匹配首家各组的牌型和长度。合法杀牌大于副牌。若无人合法杀牌，同门牌型相符的最大者赢得本墩。</p>
  <p><strong>杀牌允许拆组，首家领出仍按自动分组规则处理。</strong> 杀牌人可以把长拖拉机拆成短拖拉机和对子，也可以把对子拆成两张单牌。只能拆分实际打出的牌，每张牌只能使用一次。</p>
  <table>
    <tr><th>首家成功甩出的梅花副牌</th><th>缺梅花副牌时打出的主牌</th><th>如何匹配</th></tr>
    <tr><td>单张 A 和单张 K</td><td>一对主牌</td><td>拆成两张单牌杀。</td></tr>
    <tr><td>两连对 8899 和一对 A</td><td>打 7、红桃为主，出红桃 445566</td><td>拆成红桃 5566 和红桃 44，按两连对加一对杀。</td></tr>
  </table>
  <h4>多人杀牌或有多种拆法时怎样比</h4>
  <p>同一手牌有多种合法拆法时，自动采用能完整匹配首家牌型的<strong>最强拆法</strong>。选择最强拆法和比较多名杀牌人的大小，都按以下顺序进行。</p>
  <ol>
    <li>先比拖拉机，从最长的一组开始，再比其余拖拉机。</li>
    <li>再比对子，最后比单张。</li>
    <li>同类型、同长度的各组按牌力从大到小一一比较。第一处不同就决定胜负，全部相同则先出者胜。</li>
  </ol>
  <ul>
    <li><strong>选择拆法</strong>。打 7、无主，首家成功甩出两连对加一对。乙缺门，用梅花 22、黑桃 77 和小王对杀牌。应取黑桃 77 与小王对组成较大的两连对，梅花 22 单独作为一对。</li>
    <li><strong>比较两手杀牌</strong>。首家成功甩出一对加一单。乙、丙都缺门，各用一对主牌加一张主牌杀。若丙的对子更大，即使丙的单张更小，仍由丙压过乙。</li>
  </ul>
</section>
<section>
  <h3>六、计分、抠底与升级</h3>
  <h4>计分</h4>
  <p>5、10、K 为分牌。每张 5 计 5 分，每张 10 或 K 计 10 分，两副牌共 200 分。抓分方每赢一墩，就取得该墩四人打出的全部分牌。</p>
  <p><strong>抓分方结算分 = 赢得各墩的分牌总分 + 抠底所得分 + 庄家方甩错罚分 − 抓分方甩错罚分</strong></p>
  <p>各项按实际分值累加。抓分方得分可以为负数。</p>
  <h4>抠底</h4>
  <p>抓分方赢得最后一墩称为<strong>抠底</strong>。只有最终垫下的 8 张底牌中的分牌乘以抠底倍数，末墩打出的分牌照常计分。庄家方赢得末墩，抓分方不计底牌分。</p>
  <p><strong>抠底倍数取决于末墩赢家按首家牌型匹配后的分组。</strong> 杀牌若经过拆分，以匹配后的各组为准。</p>
  <table>
    <tr><th>末墩赢家的牌型</th><th>抠底倍数</th></tr>
    <tr><td>只有单张</td><td>2 倍</td></tr>
    <tr><td>有一对或多对，没有拖拉机</td><td>4 倍</td></tr>
    <tr><td>有拖拉机，最长的一组为 n 连对</td><td>4 × n 倍</td></tr>
  </table>
  <p>两连对 8 倍，三连对 12 倍，四连对 16 倍。互不相连的两组两连对按最长一组算 8 倍。</p>
  <ul>
    <li><strong>拆对子抠底</strong>。首家甩出两张单牌。抓分方用一对主牌拆成两张单牌杀，赢得末墩，按两张单牌算 <strong>2 倍</strong>。</li>
    <li><strong>对抠</strong>。抓分方在末墩前已抓 75 分，末墩以一对获胜，桌面还有 5 分，底牌中有 10 分。没有甩牌罚分时，结算分为 <strong>75 + 5 + 10 × 4 = 120 分</strong>。</li>
    <li><strong>拆分后抠底</strong>。首家甩出两连对加一对。抓分方把一手三连对拆成两连对加一对杀牌，赢得末墩。抠底按两连对算 <strong>8 倍</strong>。若底牌有 10 分，抠底得 80 分。</li>
  </ul>
  <h4>胜负判定</h4>
  <p>用 S 表示抓分方结算分。</p>
  <table>
    <tr><th>结算分 S</th><th>下一局应接庄者</th><th>升级结果</th></tr>
    <tr><td>S ≤ 0</td><td>庄家的对家</td><td>大光，庄家方升 3 级</td></tr>
    <tr><td>0 &lt; S &lt; 40</td><td>庄家的对家</td><td>小光，庄家方升 2 级</td></tr>
    <tr><td>40 ≤ S &lt; 80</td><td>庄家的对家</td><td>庄家方升 1 级</td></tr>
    <tr><td>80 ≤ S &lt; 120</td><td>庄家的下家</td><td>抓分方上庄，双方均不升级</td></tr>
    <tr><td>S ≥ 120</td><td>庄家的下家</td><td>抓分方上庄并升 1 级，超过 120 分的部分每满 40 分再升 1 级</td></tr>
  </table>
  <p>下一局应接庄者以本局实际坐庄的玩家为起点确定。若整场比赛尚未结束，按第二节检查新庄家及其对家能否亮牌。</p>
  <h4>升级限制</h4>
  <p>双方分别从自己的级别往上升。级别顺序为 <strong>3、4、5、6、7、8、9、10、J、Q、K、A</strong>。从当前级别的下一级起逐级计算，一旦升到 5、10 或 K 就停止，剩余级数作废。已经在打 5、10 或 K 时，获胜后可正常往上升。</p>
  <p>例如，庄家方打 4，抓分方结算分为 0。庄家方按表应升 3 级，实际只升至 5，余下 2 级作废。庄家方打 5 时若应升 2 级，则升至 7。</p>
  <h4>整场胜负</h4>
  <p><strong>恰好升到 A 时继续比赛。任何一方升过 A 时，立即赢得整场比赛。</strong> 此时不再发下一局的牌。</p>
  <table>
    <tr><th>升级前</th><th>应升级数</th><th>结果</th></tr>
    <tr><td>Q</td><td>3</td><td>必须停在 K，多出的 2 级作废</td></tr>
    <tr><td>K</td><td>1</td><td>恰好到 A，继续比赛</td></tr>
    <tr><td>K</td><td>2 或更多</td><td>越过 A，立即获胜</td></tr>
    <tr><td>A</td><td>1 或更多</td><td>越过 A，立即获胜</td></tr>
  </table>
  <p>例如，抓分方原来是 K，结算得 160 分，按表应升 2 级。该方直接越过 A 赢得整场比赛。</p>
</section>
      </article>
    </div>`;
  document.body.append(book);
  const reader=book.querySelector('article'), contents=book.querySelector('nav');
  const chapterSelect=book.querySelector('select');
  const search=book.querySelector('input'), counter=book.querySelector('[role=status]');
  const [prev,next]=book.querySelectorAll('.rbSearch button');
  const headings=Array.from(reader.querySelectorAll('h3'));
  const topics=new Map(Array.from(reader.querySelectorAll('h4'),h=>[h.textContent,h]));
  const links=headings.map((h,i)=>{
    const link=document.createElement('button');
    link.textContent=h.textContent.replace(/^[一二三四五六]、/,'');
    link.onclick=()=>{reset();jump(h);};
    chapterSelect.add(new Option(h.textContent,i));
    contents.append(link);
    return link;
  });
  chapterSelect.onchange=()=>links[chapterSelect.selectedIndex].click();
  for(const button of book.querySelectorAll('[data-topic]')){
    button.onclick=()=>{reset();jump(topics.get(button.dataset.topic));};
  }

  function jump(node) {
    reader.scrollTop+=node.getBoundingClientRect().top-reader.getBoundingClientRect().top-18;
  }
  function locate(){
    const edge=reader.getBoundingClientRect().top+36;
    let current=0;
    headings.forEach((h,i)=>{if(h.getBoundingClientRect().top<=edge)current=i;});
    chapterSelect.selectedIndex=current;
    links.forEach((link,i)=>{
      if(i!==current)link.removeAttribute('aria-current');
      else if(!link.hasAttribute('aria-current')){
        link.setAttribute('aria-current','location');
        link.scrollIntoView({block:'nearest',inline:'nearest'});
      }
    });
  }
  reader.addEventListener('scroll',locate);

  let marks=[],index=-1;
  function reset(){
    search.value='';
    findMatches();
  }
  function move(delta){
    if(!marks.length)return;
    marks[index]?.classList.remove('activeHit');
    index=(index+delta+marks.length)%marks.length;
    marks[index].classList.add('activeHit');
    counter.textContent=(index+1)+' / '+marks.length;
    jump(marks[index]);
  }
  function findMatches(){
    for(const m of marks)m.replaceWith(m.textContent);
    reader.normalize();
    marks=[];index=-1;
    const needle=search.value.trim().toLowerCase();
    counter.textContent=needle?'无匹配':'';
    prev.disabled=next.disabled=true;
    if(!needle)return;
    // Only split text nodes. Search terms are never interpreted as HTML or regex.
    const walker=document.createTreeWalker(reader,NodeFilter.SHOW_TEXT);
    const nodes=[];
    while(walker.nextNode()){
      if(!walker.currentNode.parentElement.closest('.rbQuick'))nodes.push(walker.currentNode);
    }
    for(const node of nodes){
      const text=node.data, lower=text.toLowerCase();
      let start=0,at=lower.indexOf(needle);
      if(at<0)continue;
      const part=document.createDocumentFragment();
      while(at>=0){
        const hit=document.createElement('mark');
        hit.textContent=text.slice(at,at+needle.length);
        marks.push(hit);
        part.append(text.slice(start,at),hit);
        start=at+needle.length;
        at=lower.indexOf(needle,start);
      }
      part.append(text.slice(start));
      node.replaceWith(part);
    }
    prev.disabled=next.disabled=marks.length<2;
    move(1);
  }
  prev.onclick=()=>move(-1);
  next.onclick=()=>move(1);
  search.oninput=findMatches;
  book.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();book.close();}
    if(e.key==='Enter'&&e.target===search){e.preventDefault();move(e.shiftKey?-1:1);}
  });
  book.querySelector('.rbClose').onclick=()=>book.close();
  book.addEventListener('click',event=>{
    if(event.target!==book)return;
    const r=book.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)book.close();
  });
  document.getElementById('openRules').addEventListener('click',()=>{
    book.showModal();
    locate();
  });
})();
