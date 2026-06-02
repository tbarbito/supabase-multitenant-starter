import Link from 'next/link';
import Image from 'next/image';

export default function Home() {
  return (
    <main className="relative min-h-screen w-full overflow-hidden flex flex-col items-center justify-center px-6 py-16 text-center">
      {/* Imagem de fundo */}
      <div className="absolute inset-0">
        <Image
          src="/hero-water.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
      </div>

      {/* Overlay escuro com gradiente sutil pra profundidade */}
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(10,18,30,0.78) 0%, rgba(10,18,30,0.62) 45%, rgba(10,18,30,0.85) 100%)',
        }}
      />

      {/* Conteúdo */}
      <div className="relative z-10 max-w-2xl w-full">
        <p className="text-[11px] tracking-[0.5em] text-white/60 uppercase mb-10 animate-[fadein_1.2s_ease-out]">
          · nativos ·
        </p>

        <h1
          className="font-serif font-normal text-white mb-8 tracking-tight animate-[fadein_1.4s_ease-out_0.1s_both] leading-none"
          style={{ fontSize: 'clamp(72px, 14vw, 168px)' }}
        >
          Nativos
        </h1>

        <p className="text-lg md:text-xl text-white/80 leading-relaxed mb-14 max-w-md mx-auto animate-[fadein_1.4s_ease-out_0.25s_both]">
          Sua fonte de estudo.
        </p>

        <div className="flex items-center justify-center gap-3 mb-24 animate-[fadein_1.4s_ease-out_0.4s_both]">
          <Link
            href="/auth/login"
            className="px-8 py-3.5 bg-white text-background font-semibold rounded-md hover:bg-white/90 transition-colors text-sm tracking-wide shadow-lg shadow-black/30"
          >
            Acessar
          </Link>
          <Link
            href="/auth/signup"
            className="px-8 py-3.5 text-white bg-white/10 border border-white/70 rounded-md hover:bg-white/20 hover:border-white transition-colors text-sm font-medium tracking-wide backdrop-blur-md"
          >
            Criar conta
          </Link>
        </div>

        <p className="font-serif italic text-sm text-white/50 animate-[fadein_2s_ease-out_0.8s_both]">
          a fonte flui, a origem repousa
        </p>
      </div>

      {/* Footer legal */}
      <div className="absolute bottom-6 left-0 right-0 z-10 flex justify-center gap-6 text-[11px] text-white/40 animate-[fadein_2s_ease-out_1.2s_both]">
        <Link href="/terms" className="hover:text-white/80 transition-colors">
          Termos
        </Link>
        <Link href="/privacy" className="hover:text-white/80 transition-colors">
          Privacidade
        </Link>
      </div>
    </main>
  );
}
