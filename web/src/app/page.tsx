import Link from "next/link";
import { Ecg } from "@/components/Ecg";
import { Etched, InkFilter } from "@/components/Etched";
import { Scene } from "@/components/Scene";
import { SewnSeam } from "@/components/SewnSeam";
import { ShardChip } from "@/components/ShardChip";
import { TourLink } from "@/components/TourLink";
import ui from "@/components/ui.module.css";
import styles from "./page.module.css";

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

export default function Anatomy() {
  return (
    <div className={styles.landing}>
      <InkFilter />

      <Etched image="frontis" develop={false} className={styles.hero}>
        <p className={ui.kicker}>Kiroween 2026 · Frankenstein</p>
        <h1 className={ui.display}>
          It&apos;s alive.
          <br />
          <em>Until it isn&apos;t.</em>
        </h1>
        <p className={styles.lede}>
          DeadBolt stitches three technologies that were never meant to touch: <strong>1979 cryptography</strong>, a{" "}
          <strong>Web2 heartbeat</strong> and an <strong>on-chain clock</strong>. Together they guard what only you know
          (keys, passwords, the letter you never sent) while you live, and hand it to your family when you don&apos;t. No
          lawyer reads it, and no company decides you&apos;re gone: only your own missed check-ins and the chain&apos;s clock
          do.
        </p>
        <div className={styles.ctas}>
          <TourLink className={cx(ui.btn, ui.volt)} href="/table">
            Run the 60-second experiment
          </TourLink>
          <a className={cx(ui.btn, ui.ghost)} href="#anatomy">
            See the anatomy
          </a>
        </div>
        <div className={styles.monitor}>
          <Ecg mode="IDLE" height={120} />
          <div className={styles.monitorLabel} aria-hidden="true">
            ● SUBJECT ALIVE · LAST PULSE 0d AGO
          </div>
        </div>
      </Etched>

      <section className={styles.problem} aria-labelledby="problemTitle">
        <p className={ui.kicker}>The problem</p>
        <h2 className={ui.display} id="problemTitle">
          Your keys die with you.
        </h2>
        <div className={styles.problemGrid}>
          <div>
            <b>$20B+</b>
            <span>
              in Bitcoin is locked for good because owners died without sharing their keys.<sup>1</sup>
            </span>
          </div>
          <div>
            <b>~90%</b>
            <span>
              of crypto holders worry about inheritance. Only a small fraction ever make a plan.<sup>2</sup>
            </span>
          </div>
          <div>
            <b>7%</b>
            <span>
              of crypto holders use a will, compared with 32% of other investors.<sup>3</sup>
            </span>
          </div>
        </div>
        <p className={styles.foot}>
          Crypto is just where the loss is easiest to count. Every family loses the same things when someone goes quietly:
          what only that person knew.
        </p>
        <p className={styles.sources}>
          Sources: <sup>1</sup> Law Office of Andrew Kern, <sup>2</sup> Ledger Academy, both via{" "}
          <a
            href="https://blockonomi.com/what-happens-to-crypto-when-you-die-key-statistics-and-facts/"
            rel="noopener"
            target="_blank"
          >
            Blockonomi
          </a>{" "}
          · <sup>3</sup> Cremation Institute survey via{" "}
          <a
            href="https://cointelegraph.com/news/study-89-worry-what-happens-to-their-crypto-after-they-die"
            rel="noopener"
            target="_blank"
          >
            Cointelegraph
          </a>
        </p>
      </section>

      <section className={styles.leave} aria-labelledby="leaveTitle">
        <p className={ui.kicker}>What people leave behind</p>
        <h2 className={ui.display} id="leaveTitle">
          Anything only you know.
        </h2>
        <div className={styles.leaveGrid}>
          <article>
            <span className={styles.leaveTag}>Keys</span>
            <h3>The wallet words</h3>
            <p>Seed phrases and hardware wallet PINs. Lose them and the money is gone for good.</p>
          </article>
          <article>
            <span className={styles.leaveTag}>Access</span>
            <h3>The passwords</h3>
            <p>Email, bank app and phone passcode. Without them your family is locked out of everything.</p>
          </article>
          <article>
            <span className={styles.leaveTag}>Instructions</span>
            <h3>Where things are</h3>
            <p>The land documents, the insurance policy, the lawyer&apos;s name, who still owes you money.</p>
          </article>
          <article>
            <span className={styles.leaveTag}>Words</span>
            <h3>The letter</h3>
            <p>What you meant to say and never got round to. Some things should only be read later.</p>
          </article>
        </div>
        <p className={styles.foot}>It&apos;s open source, so it outlives this hackathon.</p>
      </section>

      <div className={styles.stats}>
        <div>
          <span className={styles.statNum}>2-of-3</span>
          <span className={styles.statLabel}>shards rebuild your secret</span>
        </div>
        <div>
          <span className={styles.statNum}>0</span>
          <span className={styles.statLabel}>shards held by DeadBolt</span>
        </div>
        <div>
          <span className={styles.statNum}>14 days</span>
          <span className={styles.statLabel}>grace before release</span>
        </div>
      </div>

      <Scene image="aldini" label="Plate I: Aldini's galvanic experiments, 1804" className={styles.aldini}>
        <p className={cx(ui.kicker, styles.sceneKicker)}>Plate I · Paris, 1804</p>
        <blockquote className={styles.quote}>
          &quot;…that I might infuse a <em>spark of being</em> into the lifeless thing that lay at my feet.&quot;
        </blockquote>
        <p className={styles.cite}>
          Mary Shelley, <i>Frankenstein</i>, 1818
        </p>
        <p className={styles.cap}>Aldini&apos;s galvanic experiments: the real science Shelley read</p>
      </Scene>

      <div className={styles.sectionHead} id="anatomy">
        <p className={ui.kicker}>The anatomy</p>
        <h2 className={ui.display}>One creature, three stolen parts.</h2>
        <p>
          Mary Shelley stitched a body in 1818. We stitched a protocol. Each part is useless alone; sewn together, they do
          something none of them can do on their own.
        </p>
      </div>

      <div>
        <Etched as="section" image="brain" ink label="The Brain" className={cx(styles.organ, styles.brain)}>
          <div className={styles.organCopy}>
            <div className={styles.organTag}>Part I · 1979</div>
            <h3>The Brain</h3>
            <p className={styles.organSub}>Shamir&apos;s Secret Sharing</p>
            <p>
              Your vault key is split into three shards. Any two rebuild it, and one alone is mathematically meaningless
              noise. It&apos;s pure algebra from 1979, with no blockchain needed.
            </p>
          </div>
          <p className={styles.cap}>
            Vesalius, <i>Fabrica</i>, 1543 · the base of the brain
          </p>
        </Etched>
        <SewnSeam />
        <Etched as="section" image="heart" ink label="The Heart" className={cx(styles.organ, styles.heart)}>
          <div className={styles.organCopy}>
            <div className={styles.organTag}>Part II · Web2</div>
            <h3>The Heart</h3>
            <p className={styles.organSub}>Email &amp; Telegram heartbeat</p>
            <p>
              Every 7, 30 or 90 days, a one-tap &quot;I&apos;m alive&quot; link lands in your inbox, Telegram or texts.
              It&apos;s signed by your own Google account and we pay the fee, so no wallet is needed and your mum could do
              it. Miss three in a row, and the alarms start.
            </p>
          </div>
          <p className={styles.cap}>
            <i>Gray&apos;s Anatomy</i>, 1918 · the heart, seen from the front
          </p>
        </Etched>
        <SewnSeam />
        <Etched as="section" image="hand" ink label="The Hand" className={cx(styles.organ, styles.hand)}>
          <div className={styles.organCopy}>
            <div className={styles.organTag}>Part III · On-chain</div>
            <h3>The Hand</h3>
            <p className={styles.organSub}>Time-locked release on a chain clock</p>
            <p>
              The third shard opens only after the heartbeat <em>and</em> the grace period have both run out. That rule is
              public code nobody can change, not even us: we destroyed the key that could upgrade it. A committee of
              independent key servers hands the shard over only when the code says yes. Opening it early would take most of
              that committee cheating together, and they&apos;d still need your heir&apos;s card.
            </p>
          </div>
          <p className={styles.cap}>
            Vesalius, <i>Fabrica</i>, 1543 · a skeleton resting its hand on a skull
          </p>
        </Etched>
      </div>

      <Etched image="corpse" className={styles.lifeWrap}>
        <div className={styles.sectionHead}>
          <p className={ui.kicker}>The experiment</p>
          <h2 className={ui.display}>Four states. One direction.</h2>
        </div>
        <ol className={styles.lifecycle}>
          <li className={cx(styles.lc, styles.alive)}>
            <span className={styles.lcN}>01</span>
            <h3>Alive</h3>
            <p>You tap the pulse link and the timer resets. Nothing moves.</p>
          </li>
          <li className={cx(styles.lc, styles.flat)}>
            <span className={styles.lcN}>02</span>
            <h3>Flatline</h3>
            <p>You miss a check-in. DeadBolt reminds you, up to three times. Nothing else happens.</p>
          </li>
          <li className={cx(styles.lc, styles.grace)}>
            <span className={styles.lcN}>03</span>
            <h3>Grace</h3>
            <p>Three missed in a row opens 14 days of alarms on every channel. One tap undoes everything.</p>
          </li>
          <li className={cx(styles.lc, styles.rise)}>
            <span className={styles.lcN}>04</span>
            <h3>Resurrection</h3>
            <p>
              The clock releases shard C to your heir&apos;s account, and only theirs. They add their card and the secret
              lives again.
            </p>
          </li>
        </ol>
      </Etched>

      <div className={styles.sectionHead}>
        <p className={ui.kicker}>Who holds the parts</p>
        <h2 className={ui.display}>No one can rebuild it alone. Not even us.</h2>
      </div>
      <div className={styles.trust} role="table" aria-label="Who holds each shard">
        <div className={cx(styles.trustRow, styles.trustHead)} role="row">
          <span role="columnheader">Shard</span>
          <span role="columnheader">Held by</span>
          <span role="columnheader">What it can do alone</span>
        </div>
        <div className={styles.trustRow} role="row">
          <span role="cell">
            <ShardChip shard="a" />
          </span>
          <span role="cell">Your heir: a sealed card you give them</span>
          <span role="cell" className={styles.muted}>
            Nothing. It sleeps until shard C wakes.
          </span>
        </div>
        <div className={styles.trustRow} role="row">
          <span role="cell">
            <ShardChip shard="b" />
          </span>
          <span role="cell">You, sealed with a password only you know</span>
          <span role="cell" className={styles.muted}>
            Nothing on its own, and it&apos;s locked with your password, so even your heir can&apos;t use it. It doubles as
            a break-glass route if the chain ever fails.
          </span>
        </div>
        <div className={styles.trustRow} role="row">
          <span role="cell">
            <ShardChip shard="c" />
          </span>
          <span role="cell">Locked to the chain clock</span>
          <span role="cell" className={styles.muted}>
            Nothing until the deadline. Then it&apos;s released only to the account your heir accepted with.
          </span>
        </div>
        <p className={styles.trustFoot}>
          Invariant: before release, no single party holds 2 shards. DeadBolt&apos;s servers hold 0.
        </p>
      </div>
      <div className={styles.also}>
        <h3 className={styles.alsoTitle}>What else you&apos;re trusting, and the worst it could do</h3>
        <dl className={styles.alsoList}>
          <div>
            <dt>The rules</dt>
            <dd>
              Public code on Sui. We destroyed the key that could change it, so nobody can rewrite it later, us included.
            </dd>
          </div>
          <div>
            <dt>The key servers</dt>
            <dd>
              A committee of independent operators that only follow those rules. To open your vault early, most of them
              would have to cheat together <em>and</em> get your heir&apos;s card.
            </dd>
          </div>
          <div>
            <dt>Your Google account</dt>
            <dd>
              It signs your check-ins. If someone stole it, the worst they could do is keep your vault shut longer.
              Changing your heir or deleting the vault also needs your sealed backup.
            </dd>
          </div>
          <div>
            <dt>Your sealed backup</dt>
            <dd>
              Whoever has it <em>and</em> its password, together with your heir&apos;s card, can open the vault early.
              That&apos;s the price of a fallback, so keep them apart.
            </dd>
          </div>
          <div>
            <dt>DeadBolt</dt>
            <dd>
              Pays the fees and sends the reminders. If we vanish, you can still check in from your own wallet, and your
              heir&apos;s card plus your backup still open the vault.
            </dd>
          </div>
          <div>
            <dt>The chain going quiet</dt>
            <dd>Nothing is released, claimed or checked in on a guess. It waits.</dd>
          </div>
        </dl>
        <p className={styles.sim}>
          In this demo, sign-in, the chain clock, the key servers and the messages are simulated. The encryption, the
          2-of-3 split and the password-sealed backup are real, and run in your browser.
        </p>
      </div>

      <Scene image="raven" className={styles.end}>
        <p className={cx(ui.kicker, styles.sceneKicker)}>Nevermore</p>
        <h2 className={ui.display}>
          Some things are meant
          <br />
          to outlast you.
        </h2>
        <Link className={cx(ui.btn, ui.volt)} href="/table">
          Bring it to life
        </Link>
      </Scene>
    </div>
  );
}
