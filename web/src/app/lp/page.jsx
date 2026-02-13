export default function LandingPage() {
  const beforeSquares = Array.from({ length: 8 }, (_, i) => i);
  const afterCards = Array.from({ length: 4 }, (_, i) => i);

  const ulkaScreenshotUrl =
    "https://ucarecdn.com/4240051f-1227-4196-8413-5205af0af662/-/format/auto/";

  const problemCards = [
    {
      title: "手作業での整理に、時間がかかる",
      body: "SNSで探して、URLをコピーして、名前を書いて…。\n気づくと、作業時間ばかりかかっている。",
    },
    {
      title: "同じ人を何度も見つけてしまう",
      body: "別の検索をするたびに、\n同じ人を何度も見つけてしまい、\n重複を消す作業が地味に面倒。",
    },
    {
      title: "情報がすぐ古くなってしまう",
      body: "少し時間がたつと、\n投稿状況や活動内容が変わっていて、\n結局また探し直すことになる。",
    },
  ];

  const benefitCards = [
    {
      title: "ワンクリックで、まとめて集まります",
      body: "検索したいキーワードや、\n競合・同業ブランド名を入れるだけで、\nそれについて投稿している人と投稿内容が自動で集まります。\n人を探す作業に、\n何時間もかける必要がなくなります。",
      caption: "イラスト配置枠",
    },
    {
      title: "投稿を見て、すぐ判断できます",
      body: "集まった投稿は、\n一覧でそのまま確認できます。\nどんな投稿をしているか\nどんな雰囲気で話しているか\nを見ながら、\n「この人、合いそうかも」を直感的に判断できます。\n数字を細かく比較する必要はありません。",
      caption: "イラスト配置枠",
    },
    {
      title: "低コストで、自分専用のリストを作れます",
      body: "ULKAは、\n月額9,800円から使える、クリエイター発見ツールです。\n自社スタッフやクラウドワーカーに頼んだり、\n月額数万円のインフルエンサーデータベースを使うよりも、\n手間もコストも抑えて、継続的に使えます。",
      caption: "イラスト配置枠",
    },
  ];

  const steps = [
    {
      step: "STEP 1",
      title: "探したい言葉を入れる",
      body: "商品名やサービス名、\n競合・同業ブランド名、\n気になるキーワードを入力します。",
      caption: "図解枠：検索窓UI",
    },
    {
      step: "STEP 2",
      title: "投稿している人が、自動で集まる",
      body: "入力した言葉をもとに、\nInstagram・TikTok・YouTube・X から、\n実際に投稿している人と投稿内容が自動で集まります。",
      caption: "図解枠：投稿カード一覧",
    },
    {
      step: "STEP 3",
      title: "投稿を見て、合いそうな人を選ぶ",
      body: "集まった投稿を見ながら、\nどんな内容を発信しているか、\nどんな雰囲気かを確認します。\n「この人、いいかも」と思えたら、\nそのままリストとして残せます。",
      caption: "図解枠：チェック付き投稿カード",
    },
  ];

  const forWhom = [
    "ブランド・サービスの担当者の方",
    "広告代理店の方",
    "タレント事務所・採用担当者の方",
  ];

  const step3Icons = [
    "アイコン配置枠：フォルダ",
    "アイコン配置枠：共有",
    "アイコン配置枠：チェック",
  ];

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F]">
      <div className="mx-auto w-full max-w-[1120px] px-6 py-16 md:px-10 md:py-20">
        {/* Header (minimal) */}
        <div className="mb-10 flex items-center justify-between">
          <div className="text-base font-semibold tracking-tight text-[#1D1D1F]">
            ULKA
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/account/signin"
              className="text-sm text-[#3A3A3C] hover:text-[#1D1D1F]"
            >
              Sign In
            </a>
          </div>
        </div>

        {/* 1. Hero */}
        <section className="grid gap-10 md:grid-cols-2 md:items-center">
          <div>
            <p className="text-[34px] font-semibold leading-[1.15] tracking-tight text-[#1D1D1F] md:text-[44px]">
              SNSで人を探すの、正直めんどうじゃないですか。
            </p>
            <p className="mt-6 text-[16px] leading-8 text-[#3A3A3C] md:text-[18px]">
              ULKAは、Instagram・TikTok・YouTube・X
              から特定の話題や商品について投稿している人を探せるツールです。
            </p>

            <div className="mt-9 flex flex-wrap gap-3">
              <a
                href="#cta"
                className="inline-flex items-center justify-center rounded-2xl bg-[#007AFF] px-6 py-3 text-sm font-semibold text-white shadow-[0_6px_20px_rgba(0,122,255,0.22)] transition-colors hover:bg-[#0066D6]"
              >
                14日間無料で試す
              </a>
              <a
                href="#features"
                className="inline-flex items-center justify-center rounded-2xl border border-[#D1D1D6] bg-white px-6 py-3 text-sm font-medium text-[#1D1D1F] transition-colors hover:bg-[#F2F2F7]"
              >
                できることを見る
              </a>
            </div>
          </div>

          <div className="rounded-[28px] border border-[#E5E5EA] bg-white p-4 shadow-[0_10px_30px_rgba(0,0,0,0.05)] md:p-6">
            <img
              src="https://ucarecdn.com/4240051f-1227-4196-8413-5205af0af662/-/format/auto/"
              alt="ULKA hero image"
              className="w-full rounded-[22px] object-cover"
            />
          </div>
        </section>

        {/* 2. Problems */}
        <section className="mt-24">
          <h2 className="text-center text-[24px] font-semibold tracking-tight text-[#1D1D1F] md:text-[28px]">
            こんなお悩みありませんか？
          </h2>

          <div className="mt-7 grid gap-5 md:grid-cols-3">
            {problemCards.map((card) => (
              <div
                key={card.title}
                className="rounded-[24px] border border-[#E5E5EA] bg-white p-7 shadow-[0_8px_24px_rgba(0,0,0,0.04)]"
              >
                <div className="h-11 w-10 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC]" />
                <div className="mt-5 text-[17px] font-semibold text-[#1D1D1F]">
                  {card.title}
                </div>
                <div className="mt-2 text-[14px] leading-7 text-[#3A3A3C] whitespace-pre-line">
                  {card.body}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Empathy */}
        <section className="mt-24">
          <p className="text-[18px] leading-10 text-[#3A3A3C]">
            SNSの検索で、自社に合うクリエイターを見つけるのは、思っている以上に手間も時間もかかります。
          </p>
        </section>

        {/* 4. What ULKA does */}
        <section id="features" className="mt-24">
          <h2 className="mt-12 text-center text-[24px] font-semibold tracking-tight text-[#1D1D1F] md:text-[28px]">
            ULKAでできること
          </h2>
          <p className="mt-4 text-[14px] leading-8 text-[#3A3A3C]">
            ULKAは、Instagram・TikTok・YouTube・X
            から、特定の話題や商品について投稿している人を自動で集めるツールです。SNSをひとつずつ検索したり、手作業でリストを作る必要はありません。
          </p>

          <div className="mt-10 rounded-[28px] border border-[#E5E5EA] bg-white p-4 shadow-[0_10px_30px_rgba(0,0,0,0.05)] md:p-6">
            <div className="text-center text-xs font-semibold tracking-wide text-[#6B7280]">
              UI配置枠：ULKAの実際の画面スクリーンショット
            </div>
            <div className="mt-4 rounded-[22px] border border-[#E5E5EA] bg-[#F5F5F7] p-2">
              <img
                src={ulkaScreenshotUrl}
                alt="ULKAの画面スクリーンショット"
                className="max-h-[520px] w-full rounded-[18px] object-contain"
              />
            </div>
          </div>

          <div className="mt-10 space-y-5">
            {benefitCards.map((card, index) => {
              const isReversed = index % 2 === 1;
              const rowClassName = isReversed
                ? "flex flex-col gap-6 md:flex-row-reverse md:items-center"
                : "flex flex-col gap-6 md:flex-row md:items-center";

              return (
                <div
                  key={card.title}
                  className="rounded-[24px] border border-[#E5E5EA] bg-white p-7 shadow-[0_8px_24px_rgba(0,0,0,0.04)]"
                >
                  <div className={rowClassName}>
                    <div className="min-w-0 flex-1">
                      <div className="text-[18px] font-semibold text-[#1D1D1F]">
                        {card.title}
                      </div>
                      <p className="mt-3 text-[14px] leading-8 text-[#3A3A3C] whitespace-pre-line">
                        {card.body}
                      </p>
                    </div>

                    <div className="md:w-[360px]">
                      <div className="h-[180px] w-full rounded-2xl border border-dashed border-[#D1D1D6] bg-[#FBFBFD]" />
                      <div className="mt-2 text-xs text-[#6B7280]">
                        {card.caption}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-12 text-[14px] leading-8 text-[#3A3A3C]">
            ULKAは、SNSでクリエイターを探すときの時間・手間・コストを減らすためのツールです。
          </p>
        </section>

        {/* 5. How to use */}
        <section className="mt-24">
          <h2 className="text-center text-[24px] font-semibold tracking-tight text-[#1D1D1F] md:text-[28px]">
            使い方は、とてもシンプルです
          </h2>

          <div className="mt-8 space-y-6">
            {steps.map((s, index) => {
              const isReversed = index % 2 === 1;
              const rowClassName = isReversed
                ? "flex flex-col gap-6 md:flex-row-reverse md:items-center"
                : "flex flex-col gap-6 md:flex-row md:items-center";

              return (
                <div
                  key={s.step}
                  className="rounded-[24px] border border-[#E5E5EA] bg-white p-7 shadow-[0_8px_24px_rgba(0,0,0,0.04)]"
                >
                  <div className={rowClassName}>
                    <div className="min-w-0 flex-1">
                      <div className="inline-flex items-center rounded-full border border-[#D1D1D6] bg-[#FBFBFD] px-3 py-1 text-xs font-semibold tracking-wide text-[#3A3A3C]">
                        {s.step}
                      </div>
                      <div className="mt-3 text-[18px] font-semibold text-[#1D1D1F]">
                        {s.title}
                      </div>
                      <p className="mt-3 text-[14px] leading-8 text-[#3A3A3C] whitespace-pre-line">
                        {s.body}
                      </p>
                    </div>

                    <div className="md:w-[360px]">
                      <div className="h-[160px] w-full rounded-2xl border border-dashed border-[#D1D1D6] bg-[#FBFBFD]" />
                      <div className="mt-2 text-xs text-[#6B7280]">
                        {s.caption}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 6. Step 3 supplement */}
        <section className="mt-24">
          <div className="rounded-[28px] border border-[#E5E5EA] bg-[#F2F2F7] p-9">
            <div className="text-center text-[20px] font-semibold tracking-tight text-[#1D1D1F] md:text-[22px]">
              そのまま、次の作業にも使えます
            </div>
            <p className="mt-4 text-[14px] leading-8 text-[#3A3A3C] whitespace-pre-line">
              {
                "作ったリストは、\nキャンペーンやクライアントごとに分けたり、\n外部の人に共有することもできます。\n投稿や画像を見ながら、\nOK / NG の判断をしてもらうことも可能です。\nスプレッドシートに書き写したり、\n別の資料を作り直す必要はありません。"
              }
            </p>

            <div className="mt-7 flex flex-wrap gap-3">
              {step3Icons.map((label) => (
                <div
                  key={label}
                  className="flex items-center gap-3 rounded-2xl border border-dashed border-[#D1D1D6] bg-white px-4 py-3"
                >
                  <div className="h-9 w-9 rounded-2xl bg-[#E5E5EA]" />
                  <div className="text-xs font-medium text-[#6B7280]">
                    {label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 7. Pricing */}
        <section className="mt-24">
          <h2 className="text-center text-[24px] font-semibold tracking-tight text-[#1D1D1F] md:text-[28px]">
            料金は、ひとつだけです
          </h2>
          <p className="mt-4 text-[14px] leading-8 text-[#3A3A3C] whitespace-pre-line">
            {
              "ULKAは、\n月額9,800円（税込）で利用できます。\n複雑なプラン分けや、\n使うたびに料金が変わる仕組みはありません。"
            }
          </p>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div className="rounded-[24px] border border-[#E5E5EA] bg-white p-7 shadow-[0_8px_24px_rgba(0,0,0,0.04)]">
              <div className="text-[16px] font-semibold text-[#1D1D1F]">
                この料金に含まれるもの
              </div>
              <ul className="mt-4 space-y-2 text-[14px] text-[#3A3A3C]">
                <li>Instagram / TikTok / YouTube / X 対応</li>
                <li>クリエイターの自動収集</li>
                <li>リスト作成・整理</li>
                <li>外部共有・OK / NG 判定</li>
              </ul>
              <p className="mt-6 text-[14px] leading-8 text-[#3A3A3C]">
                契約期間の縛りはありません。
                <br />
                いつでも解約できます。
              </p>
            </div>

            <div className="rounded-[24px] border border-[#E5E5EA] bg-white p-7 shadow-[0_8px_24px_rgba(0,0,0,0.04)]">
              <div className="text-xs font-semibold tracking-wide text-[#6B7280]">
                料金カード配置枠
              </div>
              <div className="mt-4 h-[220px] w-full rounded-2xl border border-dashed border-[#D1D1D6] bg-[#FBFBFD]" />
            </div>
          </div>
        </section>

        {/* 8. Who it is for */}
        <section className="mt-24">
          <h2 className="text-center text-[24px] font-semibold tracking-tight text-[#1D1D1F] md:text-[28px]">
            こんな方に使われています
          </h2>

          <div className="mt-7 grid gap-5 md:grid-cols-3">
            {forWhom.map((label) => (
              <div
                key={label}
                className="rounded-[24px] border border-[#E5E5EA] bg-white p-7 shadow-[0_8px_24px_rgba(0,0,0,0.04)]"
              >
                <div className="h-11 w-10 rounded-xl border border-dashed border-[#D1D1D6] bg-[#FBFBFD]" />
                <div className="mt-5 text-[16px] font-semibold text-[#1D1D1F]">
                  {label}
                </div>
                <div className="mt-2 text-xs text-[#6B7280]">
                  アイコン配置枠
                </div>
              </div>
            ))}
          </div>

          <p className="mt-7 text-[14px] leading-8 text-[#3A3A3C] whitespace-pre-line">
            {"SNSで人を探す作業をしている方であれば、\nULKAを活用できます。"}
          </p>
        </section>

        {/* 9. FAQ */}
        <section className="mt-24">
          <h2 className="text-center text-[24px] font-semibold tracking-tight text-[#1D1D1F] md:text-[28px]">
            よくある質問
          </h2>

          <div className="mt-7 space-y-4">
            <div className="rounded-[24px] border border-[#E5E5EA] bg-white p-7 shadow-[0_8px_24px_rgba(0,0,0,0.04)]">
              <div className="text-[16px] font-semibold text-[#1D1D1F]">
                Q. 本当にクレジットカードの登録は必要ありませんか？
              </div>
              <div className="mt-3 text-[14px] leading-8 text-[#3A3A3C]">
                →
                必要ありません。14日間のトライアルはカード登録なしで利用できます。
              </div>
            </div>

            <div className="rounded-[24px] border border-[#E5E5EA] bg-white p-7 shadow-[0_8px_24px_rgba(0,0,0,0.04)]">
              <div className="text-[16px] font-semibold text-[#1D1D1F]">
                Q. 操作は難しくありませんか？
              </div>
              <div className="mt-3 text-[14px] leading-8 text-[#3A3A3C]">
                → 難しい操作や専門知識は必要ありません。
              </div>
            </div>

            <div className="rounded-[24px] border border-[#E5E5EA] bg-white p-7 shadow-[0_8px_24px_rgba(0,0,0,0.04)]">
              <div className="text-[16px] font-semibold text-[#1D1D1F]">
                Q. どんなクリエイターが見つかりますか？
              </div>
              <div className="mt-3 text-[14px] leading-8 text-[#3A3A3C]">
                → 実際にその話題について投稿している人が見つかります。
              </div>
            </div>
          </div>
        </section>

        {/* 10. CTA */}
        <section id="cta" className="mt-24">
          <div className="rounded-[28px] border border-[#E5E5EA] bg-white p-10 shadow-[0_10px_30px_rgba(0,0,0,0.05)]">
            <div className="text-center text-[28px] font-semibold tracking-tight text-[#1D1D1F] md:text-[32px]">
              まずは、14日間お試しください
            </div>
            <p className="mt-5 text-[14px] leading-8 text-[#3A3A3C] whitespace-pre-line">
              {
                "クレジットカード登録なしで、\n14日間のトライアルプランを利用できます。\nSNSで人を探す作業が、\nどれくらい楽になるか。\nまずは、実際に試してみてください。"
              }
            </p>

            <div className="mt-8">
              <a
                href="/account/signup"
                className="inline-flex items-center justify-center rounded-2xl bg-[#007AFF] px-7 py-3 text-sm font-semibold text-white shadow-[0_6px_20px_rgba(0,122,255,0.22)] transition-colors hover:bg-[#0066D6]"
              >
                14日間無料で試す
              </a>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
