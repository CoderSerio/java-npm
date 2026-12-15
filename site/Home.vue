<template>
<main id="main">
    <section class="hero" aria-labelledby="intro">
      <div class="stage" aria-hidden="true">
        <div class="sky"></div>
        <div class="heat"></div>
        <div class="grain"></div>
        <canvas class="embers"></canvas>
        <div class="flash"></div>
      </div>
      <div class="chips" aria-hidden="true"></div>

      <div class="hero-content">
        <button class="replay" type="button" aria-label="Replay the jpm eruption" disabled><svg class="mark" viewBox="196 62 1118 863" aria-hidden="true">
          <defs>
            <linearGradient id="wipeGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000"/><stop offset=".42" stop-color="#000"/><stop offset=".52" stop-color="#fff"/><stop offset="1" stop-color="#fff"/></linearGradient>
            <mask id="mSteam" maskUnits="userSpaceOnUse" x="250" y="-410" width="420" height="1760"><rect id="steamWipe" x="250" y="-410" width="420" height="880" fill="url(#wipeGrad)"/></mask>
            <filter id="wisp" x="-30%" y="-20%" width="160%" height="140%"><feTurbulence id="wispNoise" type="fractalNoise" baseFrequency="0.011 0.03" numOctaves="2" seed="4" result="n"/><feDisplacementMap id="wispDisp" in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>
            <radialGradient id="lavaGrad"><stop offset="0" stop-color="#fff4c8"/><stop offset=".3" stop-color="#ffb04a"/><stop offset=".65" stop-color="#ff3a1c" stop-opacity=".65"/><stop offset="1" stop-color="#ff2a1a" stop-opacity="0"/></radialGradient>
            <filter id="soft" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="14"/></filter>
          </defs>
          <g id="steam" mask="url(#mSteam)"><g filter="url(#wisp)"><g id="sway"><path fill="#f9090f" d="M 436.9 79.3 C 435.6 79.7 435.8 80.2 438.5 83.7 C 440.6 86.4 443.5 91.1 447.7 98.6 C 452.3 107 456 123.9 456 136.8 C 456 149.3 451.8 167.5 447.1 175.6 C 446.2 177.1 444.3 180.6 442.8 183.5 C 435.6 197.1 417.2 216.4 400.8 227.5 C 385.6 237.8 371.2 248.9 360.3 258.8 C 337.5 279.3 323.1 305.2 319.2 332.4 C 318.3 339 318.4 354.7 319.4 358.8 C 319.7 359.9 320.2 362.1 320.5 363.8 C 324.1 380.6 336 399.4 352.1 413.2 C 370.7 429.3 377.6 439.6 376.9 450.3 L 376.6 454 382.6 454 L 388.5 454 390.3 450.4 C 394.4 441.6 394.5 429.5 390.5 418.5 C 389.7 416.4 387.1 410.7 384.6 405.9 C 373.1 383.4 370 369.6 372.3 351 C 373.9 337.5 382.6 317.9 391.5 307.7 C 392.7 306.3 395.2 303.4 397 301.3 C 400.6 297.1 418.3 279.8 422.2 276.8 C 423.6 275.7 426.1 273.5 427.8 272 C 429.4 270.5 433.1 267.3 436 265 C 474.1 233.9 489.5 212.8 496.5 182 C 498.3 174.2 499 168.2 499 161.8 C 499 141.7 494.4 124.9 484.5 109 C 475.7 94.8 462.6 83.7 450.2 80 C 446.8 79.1 439.5 78.7 436.9 79.3 M 551.5 231.2 C 550.3 231.9 547.5 233.1 545.2 233.8 C 543 234.5 541 235.3 540.7 235.5 C 540.3 235.9 532.2 238.7 519.5 243 C 505.5 247.7 482.5 258 474.3 263.2 C 472.9 264.1 469.2 266.5 466 268.5 C 455.7 275.1 447.1 281.4 441.8 286.4 C 435.1 292.6 428.5 299.1 426.4 301.8 C 425.2 303.1 423.3 305.4 422.1 306.8 C 414.1 315.8 406.1 331.7 403.8 343.4 C 399.7 363.6 403.8 379.8 417.1 396.8 C 426.3 408.6 427.7 412.1 427.7 423 C 427.7 428.5 427.5 430.9 426.9 433 C 425.6 437.2 421.5 443.1 416.2 448.5 C 413.6 451.1 411.5 453.4 411.5 453.6 C 411.5 453.8 416.2 454 422 454 L 432.5 454 438.1 451.3 C 459.2 441.3 473.6 418.8 473.7 395.8 C 473.7 386.5 472.5 381.2 468.4 372.3 C 459.4 352.7 461.9 333 475.8 313.4 C 483.1 303.2 498.5 289.1 517 275.8 C 537.8 260.8 549.6 249.4 553.9 240.1 C 555.3 237 555.9 232.6 555 231.1 C 554.3 229.8 554.3 229.8 551.5 231.2"/></g></g></g>
          <g id="p"><path fill="#f3f4f5" fill-rule="evenodd" d="M 655.5 459.9 C 639 461 621.9 469.4 611.8 481.5 C 601.1 494.3 596.7 504.3 595 520.5 C 594.3 526.8 594.3 847.2 595 852 C 596.2 860.8 598.9 867.7 603.6 874.9 C 607.3 880.4 613.2 886.7 617.1 889.4 C 621 892.1 630.2 896.4 634.6 897.7 C 663 905.8 693.3 889.4 703.1 860.5 C 706.4 850.7 706.5 850 706.5 798.3 C 706.6 764.3 706.7 753.4 707.2 753.2 C 707.5 753.1 720.1 752.8 735.2 752.5 C 772.7 751.8 784 750.4 802.8 743.9 C 814.3 739.9 818.9 737.7 828.8 731.4 C 836.9 726.1 843.2 721 852.3 712.2 C 855 709.6 866.3 693.2 868.9 688.2 C 875.8 674.9 881.6 654.1 883 637.5 C 883.6 630 883.6 580.4 883 573.2 C 881.8 560.1 878.8 545.2 875.9 538 C 875.1 535.9 873.8 532.6 873 530.7 C 869.4 521.7 865.7 515.4 857.7 504.7 C 849.5 493.7 838.6 483.8 828.1 477.5 C 810.8 467.4 796 462.6 774 460.2 C 771.4 460 659.3 459.6 655.5 459.9 M 725.8 553.5 C 711.4 554.2 706.8 555.4 704.1 558.9 L 702.8 560.7 702.6 602 C 702.5 624.7 702.6 644.4 702.8 645.9 C 703.7 653.4 708.3 655 729.6 655 C 747.3 655 751.7 654.2 760.2 649.8 C 766.4 646.7 772.2 641.2 775.1 635.9 C 780.8 625.3 782.5 618 782.5 603.9 C 782.5 586 778.8 574.6 770.2 565.5 C 765.8 560.9 760.3 557.5 753.8 555.3 C 751.9 554.6 735.6 552.8 734.5 553.1 C 734.4 553.1 730.4 553.3 725.8 553.5"/></g>
          <g id="m"><path fill="#f3f4f5" d="M 978.2 459 C 963.3 460.6 944.5 467.1 933.2 474.6 C 911.3 489.4 898.3 509.9 893.2 537.5 L 891.8 545.2 891.5 652.2 C 891.2 760.6 891.4 771.3 892.7 778 C 894.5 786.4 899.2 797.9 903.5 804.4 C 908 811 919.5 820.7 926.9 824.1 C 935.2 827.9 947 829.4 956.4 827.8 C 968.5 825.8 976.6 821.4 986 811.7 C 995.6 801.9 1001.2 789.8 1003 775.1 C 1003.3 772.3 1003.3 746.2 1002.9 693.6 C 1002.4 620.1 1002.5 602.8 1003.2 600.9 C 1003.7 599.8 1004.9 599.4 1005.9 600 C 1006.4 600.2 1009.2 604.5 1012.2 609.6 C 1019.8 622.3 1021.8 625.6 1024.9 630.8 C 1026.4 633.2 1029.3 638.1 1031.3 641.5 C 1035.1 648.1 1044.3 663.4 1048.1 669.3 C 1052.5 676.1 1060.2 684.6 1065.3 688.3 C 1077.5 697 1093 697.8 1106 690.2 C 1110.2 687.8 1117.7 680.5 1122 674.8 C 1125.4 670.2 1143 642.7 1146.1 637.2 C 1147 635.6 1150.3 630.2 1153.4 625.2 C 1156.5 620.3 1161 612.9 1163.3 608.8 C 1167.9 600.5 1169.5 598.7 1171 599.5 C 1171.5 599.8 1172.1 600.8 1172.3 601.7 C 1172.4 602.6 1172.3 639.2 1172.1 683.1 C 1171.4 772.5 1171.4 770.2 1175.3 783.9 C 1181.2 804.6 1200 822.3 1221.5 827.6 C 1223.3 828 1227.4 828.2 1233.2 828.2 C 1246.6 828.2 1252 826.8 1262.9 820.6 C 1281.8 809.8 1292.7 792.8 1296.3 768.4 C 1297.2 762.3 1297.2 745.6 1296 649 C 1295.7 626 1295.4 595 1295.3 580 C 1295.1 551.7 1295.1 551.3 1292.8 539.8 C 1291.9 535.5 1291.8 535.2 1289.7 528.3 C 1287.1 519.8 1279.2 505.6 1272.2 497 C 1257.2 478.5 1235.7 465.5 1212.2 460.4 C 1207.3 459.4 1205.5 459.2 1193.5 459.2 C 1185.1 459.2 1178.7 459.5 1176 459.9 C 1170 460.8 1158.9 463.7 1154.2 465.4 C 1147.1 468.2 1131.8 477.2 1129 480.2 C 1128.3 481 1126.5 482.5 1125 483.7 C 1114.6 491.4 1101.2 509.4 1092.4 527.6 C 1086.9 538.8 1084.2 538.8 1078.9 527.5 C 1068.6 505.6 1055.3 488.7 1038.2 475.7 C 1031.3 470.5 1017.9 463.9 1009.7 461.8 C 999.4 459.2 987.1 458.1 978.2 459"/></g>
          <ellipse id="lava" cx="407" cy="452" rx="195" ry="38" fill="url(#lavaGrad)" filter="url(#soft)"/>
          <g id="jIn"><g id="j"><g id="jShake"><rect x="230" y="454" width="170" height="96" rx="48" fill="#256fa3"/><path fill="#256fa3" d="M 395 454 C 325.3 454.3 324.7 454.4 318.3 456.2 C 307.4 459.4 294.5 469 289.6 477.7 C 282.4 490.3 280.4 502.5 283.5 514.2 C 284.8 519.2 289.3 528.5 291.8 531.5 C 297 537.7 306.1 544.3 313.2 547 C 322.4 550.4 318.3 550.2 380.4 550.5 C 435.5 550.7 442.6 550.8 443 551.5 C 443.3 552 443.4 587.2 443.4 648.5 C 442 752.3 442.9 745.1 439.2 756.2 C 437.9 760.1 433.1 768.5 429.2 773.5 C 416.4 789 400.7 799.8 383.2 803.6 C 378.1 804.7 362.2 804.4 356.6 803.1 C 342.4 799.8 329.4 790.9 324.2 780.7 C 320.3 773.4 319.4 769.7 317.5 753.4 C 316.4 743.9 313.5 735.8 308.4 728.1 C 302.3 718.9 297.2 714.5 286.8 709.5 C 280 706.2 274.4 705 266.8 704.9 C 247.4 704.6 230.9 715.1 220.6 734.1 C 213.6 747.1 210.9 767.5 213.8 785.7 C 215.5 796.4 218 805.9 220.6 811.4 C 221.3 813.2 222 814.8 222 815 C 222 816.7 229.1 830.6 232.9 836.6 C 239.9 847.4 244.2 852.8 252.7 861.3 C 260.7 869.2 264.4 872.3 275 879.9 C 289.3 890 310 899.2 329.5 903.9 C 353.5 909.8 384.5 910.3 408.8 905.2 C 442 898.2 473.9 881.9 499.8 858.8 C 510.1 849.6 517 842.1 525.4 830.9 C 542.9 807.7 551.4 779.9 550.7 751.7 C 550.5 747.4 550 707 550 645.6 L 550 546.4 552.9 545.2 C 563.3 540.7 576.4 534.9 579.5 528.2 C 581.2 524.8 583.6 515.2 584.5 509.2 C 585.1 504.5 584.2 495.6 582.5 489 C 578.8 475.4 567.4 462.9 553.8 457.6 C 551.5 456.8 548.7 455.9 547.5 455.6 C 546.3 455.3 544.7 454.9 544 454.7 C 541.9 454.1 467.8 453.7 395 454"/></g></g></g>
          <rect id="rim" x="307" y="450" width="200" height="6" fill="none"/>
          <rect id="anchor" x="405" y="490" width="4" height="4" fill="none"/>
        </svg></button>
        <h1 id="intro"><span class="reveal">Spring Boot,</span> <em class="reveal">the npm way.</em></h1>
        <p class="lede reveal">Add Maven dependencies with jpm add. Run jpm dev to see your Java edits, then jpm build to package a runnable JAR.</p>
        <div class="install reveal">
          <div class="channels" role="group" aria-label="Install with">
            <button type="button" aria-pressed="true" data-command="npm i -g java-npm-cli" data-meta="Node.js 22+ · Windows, macOS or Linux">npm</button>
            <button type="button" aria-pressed="false" data-command="brew install coderserio/tap/jpm" data-meta="Includes Node · macOS or Linux">Homebrew</button>
          </div>
          <div class="command">
            <code class="install-command">npm i -g java-npm-cli</code>
            <button class="copy" type="button" aria-label="Copy installation command" title="Copy" data-success="Installation command copied." data-manual="Command selected. Use your system’s Copy command."><svg viewBox="0 0 24 24" aria-hidden="true"><g class="sheets"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15.5 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9.5A1.5 1.5 0 0 0 4.5 16H5"/></g><path class="tick" d="m4 12 5 5L20 6"/></svg></button>
          </div>
          <p class="install-meta">Node.js 22+ · Windows, macOS or Linux</p>
          <span class="sr-only" role="status"></span>
        </div>
        <div class="ctas reveal">
          <a class="btn primary" href="./guide/">Get started <span class="arrow" aria-hidden="true">→</span></a>
          <a class="btn example-link" href="#walk-heading">See an example <span aria-hidden="true">↓</span></a>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="map-heading">
      <div class="wrap split">
        <div class="rise">
          <p class="eyebrow">Familiar commands</p>
          <h2 id="map-heading">Commands you <em>already know.</em></h2>
          <p class="section-copy">jpm keeps the npm verbs you use every day. Underneath, Spring Initializr supplies the template, the Maven Wrapper resolves dependencies, and each project selects a JDK major version.</p>
          <a class="text-link" href="./docs/#command-overview">See all commands</a>
        </div>
        <div class="map rise delay" role="table" aria-label="npm commands and their jpm equivalents">
          <div class="map-row map-head" role="row"><span role="columnheader">With npm</span><span aria-hidden="true"></span><span role="columnheader">With jpm</span></div>
          <div class="map-row" role="row"><code class="from" role="cell">npm create vite@latest</code><span class="arrow" aria-hidden="true">→</span><code class="to" role="cell"><b>jpm create</b> hello-jpm</code></div>
          <div class="map-row" role="row"><code class="from" role="cell">npm install</code><span class="arrow" aria-hidden="true">→</span><code class="to" role="cell"><b>jpm install</b></code></div>
          <div class="map-row" role="row"><code class="from" role="cell">npm install lodash</code><span class="arrow" aria-hidden="true">→</span><code class="to" role="cell"><b>jpm add</b> com.google.guava:guava@33.5.0-jre</code></div>
          <div class="map-row" role="row"><code class="from" role="cell">npm run dev</code><span class="arrow" aria-hidden="true">→</span><code class="to" role="cell"><b>jpm dev</b></code></div>
          <div class="map-row" role="row"><code class="from" role="cell">npm test</code><span class="arrow" aria-hidden="true">→</span><code class="to" role="cell"><b>jpm test</b></code></div>
          <div class="map-row" role="row"><code class="from" role="cell">npm run build</code><span class="arrow" aria-hidden="true">→</span><code class="to" role="cell"><b>jpm build</b></code></div>
          <div class="map-row" role="row"><code class="from" role="cell">nvm use 22</code><span class="arrow" aria-hidden="true">→</span><code class="to" role="cell"><b>jpm jdk use</b> 21</code></div>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="walk-heading">
      <div class="wrap">
        <div class="walk-head rise">
          <p class="eyebrow">From zero to JAR</p>
          <h2 id="walk-heading">An empty folder to a <em>runnable JAR.</em></h2>
          <p class="section-copy">jpm uses a JDK you already have or downloads Temurin, keeps the POM in sync, and restarts the app after each successful compile while you edit.</p>
        </div>
        <fieldset class="console rise delay">
          <legend class="sr-only">Explore command examples</legend>
          <input class="flow-choice" type="radio" name="flow" id="flow-create" aria-controls="example-create">
          <input class="flow-choice" type="radio" name="flow" id="flow-serve" aria-controls="example-serve" checked>
          <input class="flow-choice" type="radio" name="flow" id="flow-build" aria-controls="example-build">
          <div class="console-bar">
            <span class="lights" aria-hidden="true"><i></i><i></i><i></i></span>
            <div class="console-keys">
              <label id="label-create" for="flow-create">Create</label>
              <label id="label-serve" for="flow-serve">Develop</label>
              <label id="label-build" for="flow-build">Build</label>
            </div>
          </div>
          <div class="screen">
            <div id="example-create" class="trace trace-create" role="region" aria-labelledby="label-create">
              <pre><code><span class="prompt" aria-hidden="true">$ </span>jpm create hello-jpm -y
<span class="prompt" aria-hidden="true">$ </span>cd hello-jpm</code></pre>
            </div>
            <div id="example-serve" class="trace trace-serve" role="region" aria-labelledby="label-serve">
              <pre><code><span class="prompt" aria-hidden="true">$ </span>jpm dev

<span class="note"># In a second terminal</span>
<span class="prompt" aria-hidden="true">$ </span>curl http://localhost:8080/
<span class="answer">{"message":"Hello from jpm!"}</span></code></pre>
            </div>
            <div id="example-build" class="trace trace-build" role="region" aria-labelledby="label-build">
              <pre><code><span class="prompt" aria-hidden="true">$ </span>jpm build
<span class="answer">[INFO] BUILD SUCCESS</span>

<span class="prompt" aria-hidden="true">$ </span>ls target/*.jar
<span class="answer">target/hello-jpm-0.0.1-SNAPSHOT.jar</span></code></pre>
            </div>
            <span class="cursor" aria-hidden="true"></span>
          </div>
        </fieldset>
      </div>
    </section>

    <section class="section" aria-labelledby="manifest-heading">
      <div class="wrap split">
        <div class="rise">
          <p class="eyebrow">Dependencies</p>
          <h2 id="manifest-heading">Maven dependencies, <em>npm commands.</em></h2>
          <p class="section-copy">Run <code>jpm add</code> to add a Maven dependency to <code>pom.xml</code> and resolve it with the project’s Maven Wrapper. <code>package.json</code> keeps a read-only copy of each POM’s project-level dependencies, without profiles or exclusions, that tools and agents can read without parsing XML.</p>
          <a class="text-link" href="./docs/configuration/">Read the configuration guide</a>
        </div>
        <figure class="manifest rise delay">
          <figcaption class="file-bar"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 1.5h5l3 3v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1Z"/><path d="M10 1.8V5h3"/></svg>package.json <small>excerpt</small></figcaption>
          <pre><code>{
  <span class="key">"java"</span>: {
    <span class="key">"dependencies"</span>: {
      <span class="hl"><span class="key">"org.assertj:assertj-core"</span>: { <span class="key">"scope"</span>: "test" }</span>
    }
  }
}</code></pre>
          <p class="manifest-foot"><b>jpm add org.assertj:assertj-core --scope test</b> edits pom.xml, then copies it here</p>
        </figure>
      </div>
    </section>

    <section class="section" aria-labelledby="faq-heading">
      <div class="wrap faq-grid">
        <div class="rise">
          <p class="eyebrow">Project support</p>
          <h2 id="faq-heading">Before you <em>install.</em></h2>
          <a class="text-link" href="./docs/troubleshooting/">Troubleshooting</a>
        </div>
        <div class="rise delay">
          <details class="faq-item">
            <summary>Which projects can I use it for?</summary>
            <p>On Windows, macOS or Linux, use <code>jpm create</code> for a new single-module Spring MVC app or <a href="./docs/#cmd-init"><code>jpm init</code></a> for an existing Spring Boot project with a Maven Wrapper, including supported multi-module builds. Gradle and creating multi-module projects are outside the current scope.</p>
          </details>
          <details class="faq-item">
            <summary>Do I need a JDK or Maven already installed?</summary>
            <p>No. If <code>jpm create</code> prints a <code>jpm jdk use</code> command, run it in the project directory before <code>jpm dev</code>. It reuses a matching local JDK or downloads Temurin. The project includes its Maven Wrapper. First-time setup needs network access.</p>
          </details>
          <details class="faq-item">
            <summary>Does the finished app need Node.js?</summary>
            <p>The CLI uses Node.js 22 or newer while you develop. The JAR produced by <code>jpm build</code> runs on a compatible Java runtime.</p>
          </details>
        </div>
      </div>
    </section>

    <section class="section finale" aria-labelledby="finale-heading">
      <div class="wrap rise">
        <img :src="'icon.png'" width="128" height="128" alt="">
        <h2 id="finale-heading">Start with <em>one command.</em></h2>
        <p class="section-copy">Install the CLI, then follow the quick start to a running endpoint, a passing test and a JAR.</p>
        <div class="install">
          <div class="command">
            <code class="install-command">npm i -g java-npm-cli</code>
            <button class="copy" type="button" aria-label="Copy installation command" title="Copy" data-success="Installation command copied." data-manual="Command selected. Use your system’s Copy command."><svg viewBox="0 0 24 24" aria-hidden="true"><g class="sheets"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15.5 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9.5A1.5 1.5 0 0 0 4.5 16H5"/></g><path class="tick" d="m4 12 5 5L20 6"/></svg></button>
          </div>
          <span class="sr-only" role="status"></span>
        </div>
        <a class="text-link" href="./guide/">Open the quick start</a>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="wrap footer-row">
      <div class="footer-info">
        <a class="brand" href="./" aria-label="jpm home"><img :src="'wordmark-dark.png'" width="320" height="247" alt=""></a>
        <a href="https://github.com/CoderSerio/java-npm/blob/HEAD/LICENSE">MIT-licensed open source</a>
      </div>
      <nav class="footer-links" aria-label="Project links">
        <a href="./docs/#command-overview">Command reference</a><a href="https://www.npmjs.com/package/java-npm-cli">npm</a><a href="https://github.com/CoderSerio/java-npm">Source</a>
      </nav>
    </div>
  </footer>
</template>
