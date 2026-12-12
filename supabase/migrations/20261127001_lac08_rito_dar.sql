-- ============================================================================
-- LAC-08 — O RITO DA DAR NO BANCO (migração 20261127001)
-- ============================================================================
-- EXPLICAÇÃO DIDÁTICA:
-- Até aqui a CGOV gravava o apetite da DAR direto em `categorias_risco`, e ele
-- valia na hora. Pela Política (minuta SEI 024241420) e pela Metodologia
-- (minuta SEI 024421455), o caminho é outro:
--
--   1. a CGOV elabora a MINUTA da DAR;
--   2. o CTGRIC se manifesta (favorável, com ressalvas ou desfavorável);
--      com ressalvas, a CGOV incorpora as ressalvas e encaminha ao CIG;
--   3. o CIG delibera (aprova ou reprova; reprovada, a minuta volta à CGOV);
--   4. o Presidente publica a PORTARIA. Só aí o apetite passa a valer.
--
-- Esta migração faz do rito o ÚNICO jeito de mudar o apetite:
--   Seção 1 — as quatro tabelas do rito;
--   Seção 2 — a visão `dar_situacao` (a etapa, as datas e o prazo);
--   Seção 3 — RLS: todos com perfil ativo leem; ninguém grava direto; e o fim
--             do UPDATE direto em `categorias_risco`;
--   Seção 4 — as RPCs da minuta, do CTGRIC e do CIG;
--   Seção 5 — as RPCs da portaria e da retificação;
--   Seção 6 — a conversão dos apetites gravados sem portaria;
--   Seção 7 — a auditoria (trilha `auditoria_log`) das quatro tabelas do rito.
--
-- O que NÃO muda: os Quadros 6, 7 e 8, o gatilho de cálculo do risco e o
-- gatilho `trg_categorias_dar_reavalia_aprovados`, que continua reavaliando os
-- riscos aprovados quando o apetite muda (agora, só dentro da RPC da portaria).
--
-- Desenho: docs/superpowers/specs/2026-11-27-lac08-rito-dar-design.md
-- ============================================================================


-- ============================================================================
-- SEÇÃO 1 — Tabelas do rito
-- ============================================================================

-- 1.1 dar_minutas: uma linha por rodada do rito.
-- `numero` é o "nº da minuta" que a tela mostra (minuta nº 1, nº 2...).
-- Etapas, na ordem:
--   minuta → no_ctgric → (ressalvas →) no_cig → aprovada_cig → publicada
-- Ex.: CTGRIC "com ressalvas" leva a `ressalvas`; "favorável" ou
-- "desfavorável" leva direto a `no_cig` (o CIG decide mesmo assim).
CREATE TABLE public.dar_minutas (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero      integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  etapa       text NOT NULL DEFAULT 'minuta'
                CONSTRAINT dar_minutas_etapa_check
                CHECK (etapa IN ('minuta', 'no_ctgric', 'ressalvas', 'no_cig', 'aprovada_cig', 'publicada')),
  criada_em   timestamptz NOT NULL DEFAULT now(),
  criada_por  uuid DEFAULT auth.uid()
);
COMMENT ON TABLE public.dar_minutas IS
  'LAC-08: uma rodada do rito da DAR (minuta → CTGRIC → CIG → portaria). Só muda pelas RPCs.';

-- Só UMA minuta fora de "publicada" por vez. O índice é "parcial" (WHERE) e
-- a chave é a constante `true`: duas linhas em andamento teriam a mesma chave
-- e a segunda é recusada (erro 23505).
CREATE UNIQUE INDEX dar_minutas_uma_em_andamento
  ON public.dar_minutas ((true))
  WHERE etapa <> 'publicada';

-- 1.2 dar_minuta_categorias: o apetite PROPOSTO de cada categoria do Quadro 2.
-- O vigente continua em `categorias_risco`; a minuta fica separada (RF-092).
CREATE TABLE public.dar_minuta_categorias (
  minuta_id         uuid NOT NULL REFERENCES public.dar_minutas(id),
  categoria_id      integer NOT NULL REFERENCES public.categorias_risco(id),
  apetite_proposto  text NOT NULL
                      CONSTRAINT dar_minuta_categorias_apetite_check
                      CHECK (apetite_proposto IN ('baixo', 'moderado', 'pendente_dar')),
  justificativa     text,
  PRIMARY KEY (minuta_id, categoria_id)
);
COMMENT ON TABLE public.dar_minuta_categorias IS
  'LAC-08: apetite proposto por categoria na minuta da DAR. Só muda nas etapas minuta e ressalvas, pela RPC.';

-- 1.3 dar_rito_eventos: o histórico do rito (IMUTÁVEL).
-- `id` é um contador: dá a ordem exata dos eventos, mesmo quando dois são
-- gravados na mesma transação (o now() seria igual).
-- `antes`/`depois` e `motivo` só existem na retificação da portaria.
CREATE TABLE public.dar_rito_eventos (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  minuta_id       uuid NOT NULL REFERENCES public.dar_minutas(id),
  tipo            text NOT NULL
                    CONSTRAINT dar_rito_eventos_tipo_check
                    CHECK (tipo IN ('encaminhada_ctgric', 'manifestacao_ctgric', 'encaminhada_cig',
                                    'deliberacao_cig', 'portaria_registrada', 'portaria_retificada')),
  data_evento     date NOT NULL
                    CONSTRAINT dar_rito_eventos_data_finita
                    CHECK (isfinite(data_evento) AND data_evento >= date '2000-01-01'),
  resultado       text,
  observacao      text,
  antes           jsonb,
  depois          jsonb,
  motivo          text,
  registrado_por  uuid DEFAULT auth.uid(),
  registrado_em   timestamptz NOT NULL DEFAULT now(),
  -- O resultado só existe na manifestação do CTGRIC e na deliberação do CIG,
  -- e cada um tem a sua lista. `resultado IS NOT NULL` é necessário: no SQL,
  -- `NULL IN (...)` dá "desconhecido" (NULL), e o CHECK aceita NULL como se
  -- fosse verdadeiro (revisão do CodeRabbit na PR #24).
  CONSTRAINT dar_rito_eventos_resultado_check CHECK (
    CASE tipo
      WHEN 'manifestacao_ctgric' THEN resultado IS NOT NULL
                                      AND resultado IN ('favoravel', 'com_ressalvas', 'desfavoravel')
      WHEN 'deliberacao_cig'     THEN resultado IS NOT NULL
                                      AND resultado IN ('aprovada', 'reprovada')
      ELSE resultado IS NULL
    END),
  -- A retificação guarda o antes, o depois e o motivo; os outros não.
  CONSTRAINT dar_rito_eventos_retificacao_check CHECK (
    CASE tipo
      WHEN 'portaria_retificada' THEN antes IS NOT NULL AND depois IS NOT NULL
                                      AND motivo IS NOT NULL AND btrim(motivo) <> ''
      ELSE antes IS NULL AND depois IS NULL AND motivo IS NULL
    END)
);
COMMENT ON TABLE public.dar_rito_eventos IS
  'LAC-08: histórico imutável do rito da DAR (encaminhamentos, CTGRIC, CIG, portaria e retificações).';

-- 1.4 dar_portarias: a portaria de cada minuta publicada.
-- Só a RPC de retificação a altera, e cada mudança vira um evento
-- `portaria_retificada` com o antes e o depois.
CREATE TABLE public.dar_portarias (
  minuta_id        uuid PRIMARY KEY REFERENCES public.dar_minutas(id),
  numero           text NOT NULL
                     CONSTRAINT dar_portarias_numero_preenchido CHECK (btrim(numero) <> ''),
  data_publicacao  date NOT NULL
                     CONSTRAINT dar_portarias_data_finita
                     CHECK (isfinite(data_publicacao) AND data_publicacao >= date '2000-01-01'),
  link             text,
  registrada_em    timestamptz NOT NULL DEFAULT now(),
  registrada_por   uuid DEFAULT auth.uid()
);
COMMENT ON TABLE public.dar_portarias IS
  'LAC-08: a portaria do Presidente que publica a DAR. Só a RPC de retificação a altera.';

-- 1.5 Imutabilidade, até para o dono do banco.
-- Evento do rito: nem UPDATE nem DELETE (como em comunicacoes_cgov).
CREATE FUNCTION public.fn_dar_evento_imutavel()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'RADAR: o histórico do rito da DAR é imutável (não se altera nem se apaga).';
END;
$$;
CREATE TRIGGER trg_dar_evento_imutavel
  BEFORE UPDATE OR DELETE ON public.dar_rito_eventos
  FOR EACH ROW EXECUTE FUNCTION public.fn_dar_evento_imutavel();

-- Minuta, categorias da minuta e portaria: podem mudar (pelas RPCs), mas
-- nunca ser apagadas. Apagar o registro do rito é "fracasso" no desenho (§2).
CREATE FUNCTION public.fn_dar_sem_apagar()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'RADAR: o registro do rito da DAR não pode ser apagado.';
END;
$$;
CREATE TRIGGER trg_dar_minutas_sem_apagar
  BEFORE DELETE ON public.dar_minutas
  FOR EACH ROW EXECUTE FUNCTION public.fn_dar_sem_apagar();
CREATE TRIGGER trg_dar_minuta_categorias_sem_apagar
  BEFORE DELETE ON public.dar_minuta_categorias
  FOR EACH ROW EXECUTE FUNCTION public.fn_dar_sem_apagar();
CREATE TRIGGER trg_dar_portarias_sem_apagar
  BEFORE DELETE ON public.dar_portarias
  FOR EACH ROW EXECUTE FUNCTION public.fn_dar_sem_apagar();

-- TRUNCATE não dispara os gatilhos de linha acima (BEFORE DELETE/UPDATE).
-- Sem estes, uma limpeza administrativa apagaria o rito inteiro sem aviso
-- (revisão do CodeRabbit na PR #24). Gatilhos de comando: um por tabela.
CREATE TRIGGER trg_dar_evento_sem_truncar
  BEFORE TRUNCATE ON public.dar_rito_eventos
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_dar_evento_imutavel();
CREATE TRIGGER trg_dar_minutas_sem_truncar
  BEFORE TRUNCATE ON public.dar_minutas
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_dar_sem_apagar();
CREATE TRIGGER trg_dar_minuta_categorias_sem_truncar
  BEFORE TRUNCATE ON public.dar_minuta_categorias
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_dar_sem_apagar();
CREATE TRIGGER trg_dar_portarias_sem_truncar
  BEFORE TRUNCATE ON public.dar_portarias
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_dar_sem_apagar();

REVOKE EXECUTE ON FUNCTION public.fn_dar_evento_imutavel() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_dar_sem_apagar()      FROM public, anon, authenticated;


-- ============================================================================
-- SEÇÃO 2 — Visão dar_situacao
-- ============================================================================
-- Uma linha: a minuta EM ANDAMENTO ou, se não houver, a ÚLTIMA PUBLICADA.
-- Traz a etapa, a data de cada passo da rodada atual, a portaria desta minuta
-- e a portaria VIGENTE (a da última minuta publicada, que é o que vale hoje).
--
-- "Rodada atual": se o CIG reprovou a minuta, ela volta à etapa `minuta` e o
-- rito recomeça. As datas mostradas são só as dos eventos DEPOIS da última
-- reprovação (o histórico completo continua em dar_rito_eventos).
--
-- Prazo (RF-195, em parte; decisão de 2026-11-23): só a etapa `ressalvas` tem
-- contador. dia_prazo = dias úteis desde a manifestação do CTGRIC até hoje
-- (Brasília); dentro_prazo = dia_prazo <= 10. Ex.: manifestação numa
-- segunda-feira, hoje na segunda seguinte → dia 5 de 10, dentro do prazo.
--
-- security_invoker: a visão lê as tabelas com os direitos de QUEM CONSULTA
-- (a RLS das tabelas vale aqui também).
CREATE VIEW public.dar_situacao
WITH (security_invoker = true) AS
WITH alvo AS (
  SELECT m.*
    FROM public.dar_minutas AS m
   ORDER BY (m.etapa <> 'publicada') DESC, m.numero DESC
   LIMIT 1
),
rodada AS (
  -- id do último evento de reprovação pelo CIG (0 se não houve).
  SELECT a.id AS minuta_id,
         coalesce(max(e.id) FILTER (WHERE e.tipo = 'deliberacao_cig' AND e.resultado = 'reprovada'), 0) AS desde
    FROM alvo AS a
    LEFT JOIN public.dar_rito_eventos AS e ON e.minuta_id = a.id
   GROUP BY a.id
),
ev AS (
  SELECT e.*
    FROM public.dar_rito_eventos AS e
    JOIN rodada AS r ON r.minuta_id = e.minuta_id AND e.id > r.desde
),
passos AS (
  SELECT
    (SELECT ev.data_evento FROM ev WHERE ev.tipo = 'encaminhada_ctgric'  ORDER BY ev.id DESC LIMIT 1) AS data_encaminhada_ctgric,
    (SELECT ev.data_evento FROM ev WHERE ev.tipo = 'manifestacao_ctgric' ORDER BY ev.id DESC LIMIT 1) AS data_manifestacao_ctgric,
    (SELECT ev.resultado   FROM ev WHERE ev.tipo = 'manifestacao_ctgric' ORDER BY ev.id DESC LIMIT 1) AS resultado_ctgric,
    (SELECT ev.data_evento FROM ev WHERE ev.tipo = 'encaminhada_cig'     ORDER BY ev.id DESC LIMIT 1) AS data_encaminhada_cig,
    (SELECT ev.data_evento FROM ev WHERE ev.tipo = 'deliberacao_cig'     ORDER BY ev.id DESC LIMIT 1) AS data_deliberacao_cig,
    (SELECT ev.resultado   FROM ev WHERE ev.tipo = 'deliberacao_cig'     ORDER BY ev.id DESC LIMIT 1) AS resultado_cig
),
reprovacao AS (
  -- A ÚLTIMA reprovação do CIG desta minuta (as datas da rodada atual não a
  -- mostram: elas só contam o que veio DEPOIS dela). Ex.: o CIG reprovou em
  -- 10/03 com a observação "Rever a categoria 2." → a tela pode avisar que a
  -- minuta voltou do CIG e por quê. Sem reprovação, as duas colunas ficam NULL.
  SELECT e.data_evento, e.observacao
    FROM public.dar_rito_eventos AS e
    JOIN alvo AS a ON a.id = e.minuta_id
   WHERE e.tipo = 'deliberacao_cig' AND e.resultado = 'reprovada'
   ORDER BY e.id DESC
   LIMIT 1
),
vigente AS (
  SELECT m.numero AS minuta_numero, p.numero, p.data_publicacao, p.link
    FROM public.dar_portarias AS p
    JOIN public.dar_minutas AS m ON m.id = p.minuta_id
   ORDER BY m.numero DESC
   LIMIT 1
)
SELECT a.id                        AS minuta_id,
       a.numero                    AS minuta_numero,
       a.etapa,
       ps.data_encaminhada_ctgric,
       ps.data_manifestacao_ctgric,
       ps.resultado_ctgric,
       ps.data_encaminhada_cig,
       ps.data_deliberacao_cig,
       ps.resultado_cig,
       p.numero                    AS portaria_numero,
       p.data_publicacao           AS portaria_data,
       p.link                      AS portaria_link,
       CASE WHEN a.etapa = 'ressalvas' AND ps.data_manifestacao_ctgric IS NOT NULL
            THEN public.fn_dias_uteis_entre(ps.data_manifestacao_ctgric, public.fn_hoje())
       END                         AS dia_prazo,
       CASE WHEN a.etapa = 'ressalvas' AND ps.data_manifestacao_ctgric IS NOT NULL
            THEN public.fn_dias_uteis_entre(ps.data_manifestacao_ctgric, public.fn_hoje()) <= 10
       END                         AS dentro_prazo,
       v.minuta_numero             AS portaria_vigente_minuta,
       v.numero                    AS portaria_vigente_numero,
       v.data_publicacao           AS portaria_vigente_data,
       v.link                      AS portaria_vigente_link,
       rp.data_evento              AS data_reprovacao_cig,
       rp.observacao               AS observacao_reprovacao_cig,
       -- O último passo da minuta, lido NA MESMA consulta que a etapa: é o que a tela
       -- devolve ao gravar (fn_dar_exigir_sem_mudanca). Numa consulta à parte, um passo
       -- novo poderia entrar no meio e a situação antiga passaria pela conferência.
       (SELECT max(e.id) FROM public.dar_rito_eventos AS e WHERE e.minuta_id = a.id) AS ultimo_evento_id
  FROM alvo AS a
 CROSS JOIN passos AS ps
  LEFT JOIN public.dar_portarias AS p ON p.minuta_id = a.id
  LEFT JOIN vigente AS v ON true
  LEFT JOIN reprovacao AS rp ON true;

COMMENT ON VIEW public.dar_situacao IS
  'LAC-08: a minuta da DAR em andamento (ou a última publicada), com as datas do rito, a portaria, o prazo das ressalvas e a última reprovação do CIG.';


-- ============================================================================
-- SEÇÃO 3 — RLS e permissões
-- ============================================================================
-- Todos com perfil ativo leem; ninguém grava direto (nem a CGOV): tudo passa
-- pelas RPCs SECURITY DEFINER das seções 4 e 5, que rodam como dono.
ALTER TABLE public.dar_minutas           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dar_minuta_categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dar_rito_eventos      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dar_portarias         ENABLE ROW LEVEL SECURITY;

CREATE POLICY "DAR minutas: leitura por quem tem perfil ativo"
  ON public.dar_minutas FOR SELECT TO authenticated
  USING ((SELECT (public.meu_perfil()).id) IS NOT NULL);
CREATE POLICY "DAR categorias da minuta: leitura por quem tem perfil ativo"
  ON public.dar_minuta_categorias FOR SELECT TO authenticated
  USING ((SELECT (public.meu_perfil()).id) IS NOT NULL);
CREATE POLICY "DAR eventos do rito: leitura por quem tem perfil ativo"
  ON public.dar_rito_eventos FOR SELECT TO authenticated
  USING ((SELECT (public.meu_perfil()).id) IS NOT NULL);
CREATE POLICY "DAR portarias: leitura por quem tem perfil ativo"
  ON public.dar_portarias FOR SELECT TO authenticated
  USING ((SELECT (public.meu_perfil()).id) IS NOT NULL);

-- O padrão do Supabase dá privilégios a `anon` e `authenticated` em toda
-- tabela nova: tiramos tudo e devolvemos só a leitura.
REVOKE ALL ON public.dar_minutas, public.dar_minuta_categorias,
              public.dar_rito_eventos, public.dar_portarias, public.dar_situacao
  FROM anon, authenticated;
GRANT SELECT ON public.dar_minutas, public.dar_minuta_categorias,
                public.dar_rito_eventos, public.dar_portarias, public.dar_situacao
  TO authenticated;

-- O fim da gravação direta do apetite.
-- Antes, a política "Categorias: CGOV altera" deixava a CGOV mudar o apetite
-- pela API, e ele valia na hora. Agora nem a CGOV grava em categorias_risco:
-- o apetite e a justificativa só mudam dentro de registrar_portaria_dar.
-- INSERT e DELETE também saem: apagar uma categoria e recriá-la com outro
-- apetite seria um atalho sem portaria. (As 8 categorias do Quadro 2 já estão
-- gravadas; o importador e a semente rodam como dono e não dependem disto.)
-- Ex.: cgov@ tenta `update categorias_risco set apetite_declarado = 'baixo'`
--      → erro 42501 (sem permissão), e nenhum risco é reavaliado.
DROP POLICY IF EXISTS "Categorias: CGOV cria"   ON public.categorias_risco;
DROP POLICY IF EXISTS "Categorias: CGOV altera" ON public.categorias_risco;
DROP POLICY IF EXISTS "Categorias: CGOV apaga"  ON public.categorias_risco;
REVOKE INSERT, UPDATE, DELETE ON public.categorias_risco FROM anon, authenticated;


-- ============================================================================
-- SEÇÃO 4 — RPCs da minuta, do CTGRIC e do CIG
-- ============================================================================
-- Todas seguem o mesmo molde (como as da LAC-04):
--   * SECURITY DEFINER: rodam como dono, porque ninguém logado grava direto
--     nas tabelas do rito (Seção 3);
--   * SET search_path = '': todo nome vem com o esquema (public.…), para
--     ninguém "trocar" uma tabela por outra de mesmo nome;
--   * 1º a checagem de CGOV (erro 42501), SÓ DEPOIS a etapa: quem não é CGOV
--     não descobre em que etapa a minuta está;
--   * FOR UPDATE na minuta: dois cliques ao mesmo tempo esperam um pelo
--     outro, e o segundo já vê a etapa nova (e é recusado com mensagem clara);
--   * mensagens "RADAR: …" em português (o front mostra o texto sem o prefixo).
--
-- Códigos de erro usados:
--   42501 (insufficient_privilege)            → não é a CGOV;
--   55000 (object_not_in_prerequisite_state)  → etapa errada;
--   22023 (invalid_parameter_value)           → valor ou data inválidos;
--   P0002 (no_data_found)                     → não há minuta em andamento.

-- 4.1 Ajudantes internos (ninguém logado os chama direto).

-- fn_dar_exigir_cgov(): para tudo se quem chama não é a CGOV com perfil ativo.
CREATE FUNCTION public.fn_dar_exigir_cgov()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT coalesce((SELECT m.papel_governanca FROM public.meu_perfil() AS m WHERE m.id IS NOT NULL) = 'cgov', false) THEN
    RAISE EXCEPTION 'RADAR: somente a CGOV registra o rito da DAR.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

-- fn_dar_travar_rito(): uma trava ÚNICA para todo o rito da DAR, até o fim
-- da transação (pg_advisory_xact_lock). O FOR UPDATE trava só a linha da
-- minuta; esta trava cobre os casos com DUAS minutas, como retificar a
-- portaria nº 1 enquanto outra sessão registra a nº 2: a segunda chamada
-- espera a primeira terminar e já vê o banco atualizado.
CREATE FUNCTION public.fn_dar_travar_rito()
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$ SELECT pg_advisory_xact_lock(hashtextextended('radar.lac08.rito_dar', 0)) $$;

-- fn_dar_etapa_legivel(etapa): o nome da etapa para as mensagens.
-- Ex.: 'no_ctgric' → 'no CTGRIC'.
CREATE FUNCTION public.fn_dar_etapa_legivel(p_etapa text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE p_etapa
    WHEN 'minuta'       THEN 'minuta'
    WHEN 'no_ctgric'    THEN 'no CTGRIC'
    WHEN 'ressalvas'    THEN 'incorporação das ressalvas'
    WHEN 'no_cig'       THEN 'no CIG'
    WHEN 'aprovada_cig' THEN 'aprovada pelo CIG'
    WHEN 'publicada'    THEN 'publicada'
    ELSE p_etapa
  END;
$$;

-- fn_dar_conferir_data(minuta, data, rótulo): a data do passo precisa existir,
-- não pode ser futura (hoje em Brasília, fn_hoje()) nem anterior à do passo
-- anterior desta minuta (o maior data_evento já gravado nela).
-- Ex.: CIG deliberou em 10/03; portaria de 05/03 → recusada.
CREATE FUNCTION public.fn_dar_conferir_data(p_minuta uuid, p_data date, p_rotulo text)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_anterior date;
BEGIN
  IF p_data IS NULL THEN
    RAISE EXCEPTION 'RADAR: informe a data %.', p_rotulo
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT isfinite(p_data) OR p_data < date '2000-01-01' THEN
    RAISE EXCEPTION 'RADAR: a data % é inválida.', p_rotulo
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_data > public.fn_hoje() THEN
    RAISE EXCEPTION 'RADAR: a data % não pode ser futura.', p_rotulo
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  SELECT max(e.data_evento) INTO v_anterior
    FROM public.dar_rito_eventos AS e
   WHERE e.minuta_id = p_minuta
     AND e.tipo <> 'portaria_retificada';
  IF v_anterior IS NOT NULL AND p_data < v_anterior THEN
    RAISE EXCEPTION 'RADAR: a data % não pode ser anterior à do passo anterior (%).',
      p_rotulo, to_char(v_anterior, 'DD/MM/YYYY')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- Nenhum passo de uma minuta nova vem antes da portaria que está em vigor
  -- (a da última minuta publicada, que não é esta).
  -- Ex.: DAR vigente publicada em 15/04/2025 → encaminhar a minuta nº 2 ao
  --      CTGRIC em 01/03/2025 é recusado.
  SELECT p.data_publicacao INTO v_anterior
    FROM public.dar_portarias AS p
    JOIN public.dar_minutas AS m ON m.id = p.minuta_id
   WHERE p.minuta_id <> p_minuta
   ORDER BY m.numero DESC
   LIMIT 1;
  IF v_anterior IS NOT NULL AND p_data < v_anterior THEN
    RAISE EXCEPTION 'RADAR: a data % não pode ser anterior à portaria vigente (%).',
      p_rotulo, to_char(v_anterior, 'DD/MM/YYYY')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
END;
$$;

-- fn_dar_minuta_em_andamento(): a minuta fora de "publicada", travada
-- (FOR UPDATE) até o fim da transação. Sem minuta em andamento → erro.
CREATE FUNCTION public.fn_dar_minuta_em_andamento()
RETURNS public.dar_minutas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_m public.dar_minutas;
BEGIN
  SELECT m.* INTO v_m
    FROM public.dar_minutas AS m
   WHERE m.etapa <> 'publicada'
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RADAR: não há minuta da DAR em andamento.'
      USING ERRCODE = 'no_data_found';
  END IF;
  RETURN v_m;
END;
$$;

-- fn_dar_exigir_etapa(minuta, etapa esperada, ação): recusa a etapa errada.
-- Ex.: encaminhar ao CTGRIC com a minuta "no CIG" →
--   'RADAR: não é possível encaminhar ao CTGRIC: a minuta está na etapa "no CIG".'
CREATE FUNCTION public.fn_dar_exigir_etapa(p_m public.dar_minutas, p_etapa text, p_acao text)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  IF p_m.etapa IS DISTINCT FROM p_etapa THEN
    RAISE EXCEPTION 'RADAR: não é possível %: a minuta está na etapa "%".',
      p_acao, public.fn_dar_etapa_legivel(p_m.etapa)
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.fn_dar_exigir_cgov()                                FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_dar_travar_rito()                                FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_dar_etapa_legivel(text)                          FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_dar_conferir_data(uuid, date, text)              FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_dar_minuta_em_andamento()                        FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_dar_exigir_etapa(public.dar_minutas, text, text) FROM public, anon, authenticated;

-- 4.2 salvar_minuta_dar(p): cria a minuta (se não houver) ou atualiza a que
-- está em andamento. Só nas etapas "minuta" e "ressalvas".
-- p = {"categorias": [{"categoria_id": 2, "apetite_proposto": "baixo",
--                      "justificativa": "..."}, ...]}
-- Na 1ª vez, a minuta nasce com as 8 categorias copiadas do VIGENTE; depois,
-- só as categorias enviadas mudam. Devolve o id da minuta.
-- Ex.: salvar_minuta_dar('{"categorias": [{"categoria_id": 2,
--        "apetite_proposto": "baixo", "justificativa": "Proposta."}]}')
--      → a minuta passa a propor "baixo" para Operacional; o vigente não muda.
CREATE FUNCTION public.salvar_minuta_dar(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_m     public.dar_minutas;
  v_item  jsonb;
  v_cat   integer;
  v_ap    text;
BEGIN
  PERFORM public.fn_dar_exigir_cgov();
  PERFORM public.fn_dar_travar_rito();

  IF p IS NULL OR jsonb_typeof(p -> 'categorias') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'RADAR: envie a lista de categorias da minuta.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT m.* INTO v_m
    FROM public.dar_minutas AS m
   WHERE m.etapa <> 'publicada'
     FOR UPDATE;

  IF NOT FOUND THEN
    -- Não há minuta em andamento: abre a próxima, partindo do vigente.
    -- (Dois cliques ao mesmo tempo: o índice único recusa a 2ª.)
    BEGIN
      INSERT INTO public.dar_minutas (etapa) VALUES ('minuta') RETURNING * INTO v_m;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'RADAR: outra minuta da DAR acabou de ser aberta. Atualize a página.'
        USING ERRCODE = 'object_not_in_prerequisite_state';
    END;
    INSERT INTO public.dar_minuta_categorias (minuta_id, categoria_id, apetite_proposto, justificativa)
    SELECT v_m.id, c.id, c.apetite_declarado, c.justificativa_dar
      FROM public.categorias_risco AS c;
  ELSIF v_m.etapa = 'no_ctgric' THEN
    RAISE EXCEPTION 'RADAR: A minuta foi encaminhada ao CTGRIC e está só para leitura.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  ELSIF v_m.etapa = 'no_cig' THEN
    RAISE EXCEPTION 'RADAR: A minuta foi encaminhada ao CIG e está só para leitura.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  ELSIF v_m.etapa = 'aprovada_cig' THEN
    RAISE EXCEPTION 'RADAR: A minuta foi aprovada pelo CIG e aguarda a portaria; está só para leitura.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  FOR v_item IN SELECT jsonb_array_elements(p -> 'categorias') LOOP
    -- Só aceita número INTEIRO: `2.6` não pode virar a categoria 3 (o cast
    -- de numeric para integer arredonda). Ex.: 2 vale; 2.6 e 1e20 são recusados.
    v_cat := CASE WHEN jsonb_typeof(v_item -> 'categoria_id') = 'number'
                       AND (v_item ->> 'categoria_id')::numeric BETWEEN 1 AND 2147483647
                       AND (v_item ->> 'categoria_id')::numeric = trunc((v_item ->> 'categoria_id')::numeric)
                  THEN (v_item ->> 'categoria_id')::numeric::integer END;
    v_ap  := v_item ->> 'apetite_proposto';
    IF v_cat IS NULL OR NOT EXISTS (SELECT 1 FROM public.categorias_risco AS c WHERE c.id = v_cat) THEN
      RAISE EXCEPTION 'RADAR: a categoria % não está no Quadro 2.', coalesce(v_item ->> 'categoria_id', '(vazia)')
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_ap IS NULL OR v_ap NOT IN ('baixo', 'moderado', 'pendente_dar') THEN
      RAISE EXCEPTION 'RADAR: apetite proposto inválido: use baixo, moderado ou pendente_dar.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    INSERT INTO public.dar_minuta_categorias (minuta_id, categoria_id, apetite_proposto, justificativa)
    VALUES (v_m.id, v_cat, v_ap, nullif(btrim(coalesce(v_item ->> 'justificativa', '')), ''))
    ON CONFLICT (minuta_id, categoria_id) DO UPDATE
      SET apetite_proposto = EXCLUDED.apetite_proposto,
          -- Sem a chave "justificativa" no item, a que já estava fica.
          -- Ex.: {"categoria_id": 2, "apetite_proposto": "baixo"} só muda o apetite.
          justificativa    = CASE WHEN v_item ? 'justificativa'
                                  THEN EXCLUDED.justificativa
                                  ELSE public.dar_minuta_categorias.justificativa END
      -- Só grava o que mudou: a tela manda as 8 categorias a cada "Salvar", e um UPDATE
      -- sem mudança ainda assim entraria na trilha de auditoria.
      WHERE (public.dar_minuta_categorias.apetite_proposto, public.dar_minuta_categorias.justificativa)
            IS DISTINCT FROM
            (EXCLUDED.apetite_proposto,
             CASE WHEN v_item ? 'justificativa' THEN EXCLUDED.justificativa
                  ELSE public.dar_minuta_categorias.justificativa END);
  END LOOP;

  RETURN v_m.id;
END;
$$;

-- 4.3 encaminhar_minuta_dar_ctgric(data): minuta → no_ctgric.
CREATE FUNCTION public.encaminhar_minuta_dar_ctgric(p_data date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_m public.dar_minutas;
BEGIN
  PERFORM public.fn_dar_exigir_cgov();
  PERFORM public.fn_dar_travar_rito();
  v_m := public.fn_dar_minuta_em_andamento();
  PERFORM public.fn_dar_exigir_etapa(v_m, 'minuta', 'encaminhar ao CTGRIC');
  PERFORM public.fn_dar_conferir_data(v_m.id, p_data, 'do encaminhamento ao CTGRIC');
  INSERT INTO public.dar_rito_eventos (minuta_id, tipo, data_evento)
  VALUES (v_m.id, 'encaminhada_ctgric', p_data);
  UPDATE public.dar_minutas SET etapa = 'no_ctgric' WHERE id = v_m.id;
END;
$$;

-- fn_dar_exigir_sem_mudanca(minuta, último evento visto): recusa a gravação
-- quando o rito andou depois que a pessoa abriu a tela. Só conferir a etapa não
-- basta: depois de uma reprovação e de uma rodada nova, a minuta volta à mesma
-- etapa, e uma confirmação antiga aprovaria algo que o CIG não analisou.
-- Cada passo grava um evento, então o maior id da minuta identifica a rodada.
-- Ex.: a tela viu o evento 12; outra pessoa gravou o 13 → recusada.
CREATE FUNCTION public.fn_dar_exigir_sem_mudanca(p_minuta uuid, p_ultimo_evento bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_ultimo_evento IS DISTINCT FROM
     (SELECT max(e.id) FROM public.dar_rito_eventos AS e WHERE e.minuta_id = p_minuta) THEN
    RAISE EXCEPTION 'RADAR: o rito da DAR mudou desde que a tela foi aberta. Confira a situação atual e registre de novo.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.fn_dar_exigir_sem_mudanca(uuid, bigint) FROM public, anon, authenticated;

-- 4.4 registrar_manifestacao_ctgric_dar(resultado, data, observação):
-- no_ctgric → ressalvas (com ressalvas) ou no_cig (favorável/desfavorável;
-- o CIG decide mesmo com manifestação desfavorável).
CREATE FUNCTION public.registrar_manifestacao_ctgric_dar(p_resultado text, p_data date, p_observacao text, p_ultimo_evento bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_m public.dar_minutas;
BEGIN
  PERFORM public.fn_dar_exigir_cgov();
  PERFORM public.fn_dar_travar_rito();
  v_m := public.fn_dar_minuta_em_andamento();
  PERFORM public.fn_dar_exigir_etapa(v_m, 'no_ctgric', 'registrar a manifestação do CTGRIC');
  PERFORM public.fn_dar_exigir_sem_mudanca(v_m.id, p_ultimo_evento);
  IF p_resultado IS NULL OR p_resultado NOT IN ('favoravel', 'com_ressalvas', 'desfavoravel') THEN
    RAISE EXCEPTION 'RADAR: resultado do CTGRIC inválido: use favoravel, com_ressalvas ou desfavoravel.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.fn_dar_conferir_data(v_m.id, p_data, 'da manifestação do CTGRIC');
  INSERT INTO public.dar_rito_eventos (minuta_id, tipo, data_evento, resultado, observacao)
  VALUES (v_m.id, 'manifestacao_ctgric', p_data, p_resultado, nullif(btrim(coalesce(p_observacao, '')), ''));
  UPDATE public.dar_minutas
     SET etapa = CASE WHEN p_resultado = 'com_ressalvas' THEN 'ressalvas' ELSE 'no_cig' END
   WHERE id = v_m.id;
END;
$$;

-- 4.5 encaminhar_minuta_dar_cig(data): ressalvas → no_cig (depois de
-- incorporar as ressalvas do CTGRIC).
CREATE FUNCTION public.encaminhar_minuta_dar_cig(p_data date, p_ultimo_evento bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_m public.dar_minutas;
BEGIN
  PERFORM public.fn_dar_exigir_cgov();
  PERFORM public.fn_dar_travar_rito();
  v_m := public.fn_dar_minuta_em_andamento();
  PERFORM public.fn_dar_exigir_etapa(v_m, 'ressalvas', 'encaminhar ao CIG');
  PERFORM public.fn_dar_exigir_sem_mudanca(v_m.id, p_ultimo_evento);
  PERFORM public.fn_dar_conferir_data(v_m.id, p_data, 'do encaminhamento ao CIG');
  INSERT INTO public.dar_rito_eventos (minuta_id, tipo, data_evento)
  VALUES (v_m.id, 'encaminhada_cig', p_data);
  UPDATE public.dar_minutas SET etapa = 'no_cig' WHERE id = v_m.id;
END;
$$;

-- 4.6 registrar_deliberacao_cig_dar(resultado, data, observação):
-- no_cig → aprovada_cig; reprovada → volta a "minuta" (a CGOV ajusta; o
-- ajuste em 30 dias da F3.13 não tem contador, decisão de 2026-11-23).
CREATE FUNCTION public.registrar_deliberacao_cig_dar(p_resultado text, p_data date, p_observacao text, p_ultimo_evento bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_m public.dar_minutas;
BEGIN
  PERFORM public.fn_dar_exigir_cgov();
  PERFORM public.fn_dar_travar_rito();
  v_m := public.fn_dar_minuta_em_andamento();
  PERFORM public.fn_dar_exigir_etapa(v_m, 'no_cig', 'registrar a deliberação do CIG');
  PERFORM public.fn_dar_exigir_sem_mudanca(v_m.id, p_ultimo_evento);
  IF p_resultado IS NULL OR p_resultado NOT IN ('aprovada', 'reprovada') THEN
    RAISE EXCEPTION 'RADAR: resultado do CIG inválido: use aprovada ou reprovada.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.fn_dar_conferir_data(v_m.id, p_data, 'da deliberação do CIG');
  INSERT INTO public.dar_rito_eventos (minuta_id, tipo, data_evento, resultado, observacao)
  VALUES (v_m.id, 'deliberacao_cig', p_data, p_resultado, nullif(btrim(coalesce(p_observacao, '')), ''));
  UPDATE public.dar_minutas
     SET etapa = CASE WHEN p_resultado = 'aprovada' THEN 'aprovada_cig' ELSE 'minuta' END
   WHERE id = v_m.id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.salvar_minuta_dar(jsonb)                              FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.encaminhar_minuta_dar_ctgric(date)                    FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.registrar_manifestacao_ctgric_dar(text, date, text, bigint)   FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.encaminhar_minuta_dar_cig(date, bigint)                       FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.registrar_deliberacao_cig_dar(text, date, text, bigint)       FROM public, anon;
GRANT  EXECUTE ON FUNCTION public.salvar_minuta_dar(jsonb)                              TO authenticated;
GRANT  EXECUTE ON FUNCTION public.encaminhar_minuta_dar_ctgric(date)                    TO authenticated;
GRANT  EXECUTE ON FUNCTION public.registrar_manifestacao_ctgric_dar(text, date, text, bigint)   TO authenticated;
GRANT  EXECUTE ON FUNCTION public.encaminhar_minuta_dar_cig(date, bigint)                       TO authenticated;
GRANT  EXECUTE ON FUNCTION public.registrar_deliberacao_cig_dar(text, date, text, bigint)       TO authenticated;


-- ============================================================================
-- SEÇÃO 5 — RPCs da portaria e da retificação
-- ============================================================================

-- fn_dar_conferir_link(link): vazio pode; preenchido, começa com http(s)://
-- e traz um endereço, sem espaços. Ex.: "https://" sozinho é recusado.
CREATE FUNCTION public.fn_dar_conferir_link(p_link text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
BEGIN
  IF v_link IS NOT NULL AND v_link !~* '^https?://[^[:space:]/?#][^[:space:]]*$' THEN
    RAISE EXCEPTION 'RADAR: o link da portaria deve começar com http:// ou https:// e trazer o endereço.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN v_link;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.fn_dar_conferir_link(text) FROM public, anon, authenticated;

-- 5.1 registrar_portaria_dar(número, data, link): aprovada_cig → publicada.
-- É o ÚNICO lugar em que o apetite muda (RF-093). Para cada categoria em que
-- a minuta difere do vigente, grava o apetite e a justificativa propostos.
-- O gatilho trg_categorias_dar_reavalia_aprovados (migração 20261116004, sem
-- mudança) reavalia os riscos aprovados daquela categoria.
-- Ex.: minuta propõe Operacional "baixo"; um risco aprovado Médio de
--      Operacional passa a Risco Crítico e volta para homologação.
-- Clique duplo: o 2º chamado espera o 1º (FOR UPDATE); quando roda, a minuta
-- já está "publicada" e ele é recusado, sem reavaliar ninguém de novo.
CREATE FUNCTION public.registrar_portaria_dar(p_numero text, p_data date, p_link text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_m      public.dar_minutas;
  v_numero text := nullif(btrim(coalesce(p_numero, '')), '');
  v_link   text;
BEGIN
  PERFORM public.fn_dar_exigir_cgov();
  PERFORM public.fn_dar_travar_rito();

  SELECT m.* INTO v_m
    FROM public.dar_minutas AS m
   WHERE m.etapa <> 'publicada'
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RADAR: não há minuta aprovada pelo CIG aguardando portaria (a última já foi publicada). Atualize a página.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  PERFORM public.fn_dar_exigir_etapa(v_m, 'aprovada_cig', 'registrar a portaria');

  IF v_numero IS NULL THEN
    RAISE EXCEPTION 'RADAR: informe o número da portaria.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.fn_dar_conferir_data(v_m.id, p_data, 'da portaria');
  v_link := public.fn_dar_conferir_link(p_link);

  INSERT INTO public.dar_portarias (minuta_id, numero, data_publicacao, link)
  VALUES (v_m.id, v_numero, p_data, v_link);
  INSERT INTO public.dar_rito_eventos (minuta_id, tipo, data_evento)
  VALUES (v_m.id, 'portaria_registrada', p_data);

  -- O apetite passa a valer. Só as categorias que mudam são tocadas (assim o
  -- gatilho e a trilha de auditoria só registram o que mudou de fato).
  UPDATE public.categorias_risco AS c
     SET apetite_declarado = mc.apetite_proposto,
         justificativa_dar = mc.justificativa
    FROM public.dar_minuta_categorias AS mc
   WHERE mc.minuta_id = v_m.id
     AND mc.categoria_id = c.id
     AND (c.apetite_declarado IS DISTINCT FROM mc.apetite_proposto
          OR c.justificativa_dar IS DISTINCT FROM mc.justificativa);

  UPDATE public.dar_minutas SET etapa = 'publicada' WHERE id = v_m.id;
END;
$$;

-- 5.2 retificar_portaria_dar(minuta, número, data, link, motivo): corrige o
-- registro da ÚLTIMA portaria publicada (a que está vigente).
-- O primeiro argumento é o número da minuta da portaria que a pessoa VIU na
-- tela (`portaria_vigente_minuta` da visão). Se, nesse meio tempo, outra
-- portaria foi publicada, a retificação é recusada em vez de alterar a errada
-- (revisão do CodeRabbit na PR #24). NÃO toca no apetite nem
-- reavalia riscos: só corrige número, data ou link, com motivo obrigatório.
-- Cada retificação vira um evento `portaria_retificada` com o antes e o depois.
-- Ex.: a data foi digitada 15/04 em vez de 14/04 → retificar com o motivo
--      "A data foi digitada errada."; o apetite e a criticidade não mudam.
CREATE FUNCTION public.retificar_portaria_dar(p_minuta integer, p_numero text, p_data date, p_link text, p_motivo text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_m        public.dar_minutas;
  v_p        public.dar_portarias;
  v_numero   text := nullif(btrim(coalesce(p_numero, '')), '');
  v_motivo   text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_link     text;
  v_cig      date;
  v_antes    jsonb;
  v_depois   jsonb;
  v_prox     date;
  v_prox_n   integer;
BEGIN
  PERFORM public.fn_dar_exigir_cgov();
  PERFORM public.fn_dar_travar_rito();

  IF v_motivo IS NULL THEN
    RAISE EXCEPTION 'RADAR: informe o motivo da retificação.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A última minuta publicada (a da portaria vigente), travada.
  SELECT m.* INTO v_m
    FROM public.dar_minutas AS m
   WHERE m.etapa = 'publicada'
   ORDER BY m.numero DESC
   LIMIT 1
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RADAR: não há portaria da DAR publicada para retificar.'
      USING ERRCODE = 'no_data_found';
  END IF;
  SELECT p.* INTO v_p FROM public.dar_portarias AS p WHERE p.minuta_id = v_m.id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RADAR: não há portaria da DAR publicada para retificar.'
      USING ERRCODE = 'no_data_found';
  END IF;
  -- A portaria que a pessoa viu ainda é a vigente?
  -- Ex.: a tela mostrava a da minuta nº 1; entrementes saiu a da nº 2 → recusa.
  IF p_minuta IS DISTINCT FROM v_m.numero THEN
    RAISE EXCEPTION 'RADAR: a portaria vigente mudou desde que você abriu a tela. Atualize a página e confira qual portaria retificar.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  IF v_numero IS NULL THEN
    RAISE EXCEPTION 'RADAR: informe o número da portaria.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_data IS NULL THEN
    RAISE EXCEPTION 'RADAR: informe a data da portaria.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT isfinite(p_data) OR p_data < date '2000-01-01' THEN
    RAISE EXCEPTION 'RADAR: a data da portaria é inválida.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_data > public.fn_hoje() THEN
    RAISE EXCEPTION 'RADAR: a data da portaria não pode ser futura.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A data corrigida pode ser ANTERIOR à registrada (é para isso que se
  -- retifica), mas não anterior à deliberação do CIG que aprovou a minuta.
  SELECT max(e.data_evento) INTO v_cig
    FROM public.dar_rito_eventos AS e
   WHERE e.minuta_id = v_m.id AND e.tipo = 'deliberacao_cig' AND e.resultado = 'aprovada';
  IF v_cig IS NOT NULL AND p_data < v_cig THEN
    RAISE EXCEPTION 'RADAR: a data da portaria não pode ser anterior à deliberação do CIG (%).',
      to_char(v_cig, 'DD/MM/YYYY')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- Nenhum passo de minuta POSTERIOR pode ficar antes da portaria corrigida
  -- (o rito recusa isso ao encaminhar; a retificação não pode burlar).
  -- Ex.: minuta nº 2 encaminhada ao CTGRIC em 12/04; retificar a portaria nº 1
  --      para 15/04 deixaria o encaminhamento ANTES da portaria → recusado.
  SELECT e.data_evento, m2.numero INTO v_prox, v_prox_n
    FROM public.dar_rito_eventos AS e
    JOIN public.dar_minutas AS m2 ON m2.id = e.minuta_id
   WHERE m2.numero > v_m.numero
   ORDER BY e.data_evento, e.id
   LIMIT 1;
  IF v_prox IS NOT NULL AND p_data > v_prox THEN
    RAISE EXCEPTION 'RADAR: a data da portaria não pode ser posterior ao primeiro passo da minuta nº % (%).',
      v_prox_n, to_char(v_prox, 'DD/MM/YYYY')
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_link := public.fn_dar_conferir_link(p_link);

  v_antes  := jsonb_build_object('numero', v_p.numero, 'data_publicacao', v_p.data_publicacao, 'link', v_p.link);
  v_depois := jsonb_build_object('numero', v_numero,   'data_publicacao', p_data,             'link', v_link);
  IF v_antes = v_depois THEN
    RAISE EXCEPTION 'RADAR: a retificação não muda nada: confira o número, a data e o link.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  UPDATE public.dar_portarias
     SET numero = v_numero, data_publicacao = p_data, link = v_link
   WHERE minuta_id = v_m.id;
  INSERT INTO public.dar_rito_eventos (minuta_id, tipo, data_evento, antes, depois, motivo)
  VALUES (v_m.id, 'portaria_retificada', public.fn_hoje(), v_antes, v_depois, v_motivo);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.registrar_portaria_dar(text, date, text)       FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.retificar_portaria_dar(integer, text, date, text, text) FROM public, anon;
GRANT  EXECUTE ON FUNCTION public.registrar_portaria_dar(text, date, text)       TO authenticated;
GRANT  EXECUTE ON FUNCTION public.retificar_portaria_dar(integer, text, date, text, text) TO authenticated;


-- ============================================================================
-- SEÇÃO 6 — Os apetites gravados SEM portaria (decisão de 2026-11-27)
-- ============================================================================
-- Até esta migração, a CGOV gravava o apetite direto, sem portaria. Pela
-- decisão do responsável, esses apetites voltam a "Pendente de DAR" (como no
-- quadro "Vigente" da P-01), e os valores de antes viram a PRIMEIRA MINUTA,
-- para a CGOV não perder o trabalho: ela segue o rito a partir dela.
--
-- fn_dar_converter_sem_portaria() só age se houver categoria com apetite
-- (≠ pendente_dar) e NENHUMA portaria registrada:
--   1. cria a minuta na etapa "minuta" com os apetites e as justificativas de hoje;
--   2. põe as 8 categorias em "pendente_dar", sem justificativa. O gatilho de
--      reavaliação recalcula os riscos aprovados. Efeito esperado: só o
--      residual Médio muda (de crítico ou não crítico para pendente); Alto e
--      Extremo já eram críticos e continuam; nenhum risco ENTRA no Risco
--      Crítico, então ninguém volta à homologação. (Pela trava da LAC-13, o
--      Médio aprovado com "Aceitar" e DAR pendente volta à unidade para ajuste.)
--   3. devolve (categorias que tinham apetite, riscos aprovados que mudaram).
--
-- No `db:reset` local, esta migração roda ANTES da semente: as categorias
-- ainda não existem e a função devolve (0, 0). A semente grava, depois, uma
-- DAR de exemplo já com portaria. Na nuvem do piloto (só com [AUTORIZAÇÃO]),
-- é aqui que os passos 1 a 3 têm efeito.
CREATE FUNCTION public.fn_dar_converter_sem_portaria()
RETURNS TABLE (categorias integer, riscos_mudados integer)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_cats    integer;
  v_minuta  uuid;
  v_antes   jsonb;
  v_mudados integer;
BEGIN
  SELECT count(*)::integer INTO v_cats
    FROM public.categorias_risco AS c
   WHERE c.apetite_declarado <> 'pendente_dar';

  IF v_cats = 0 OR EXISTS (SELECT 1 FROM public.dar_portarias) THEN
    RETURN QUERY SELECT 0, 0;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.dar_minutas WHERE etapa <> 'publicada') THEN
    RAISE EXCEPTION 'LAC-08: há minuta da DAR em andamento sem portaria; confira antes de converter.';
  END IF;

  -- Fotografia dos aprovados ANTES (id → status_critico).
  SELECT coalesce(jsonb_object_agg(r.id, r.status_critico), '{}'::jsonb) INTO v_antes
    FROM public.riscos AS r WHERE r.status_fluxo = 'aprovado';

  -- 1. A minuta nº 1 guarda os valores de hoje.
  INSERT INTO public.dar_minutas (etapa) VALUES ('minuta') RETURNING id INTO v_minuta;
  INSERT INTO public.dar_minuta_categorias (minuta_id, categoria_id, apetite_proposto, justificativa)
  SELECT v_minuta, c.id, c.apetite_declarado, c.justificativa_dar
    FROM public.categorias_risco AS c;

  -- 2. O vigente volta a "Pendente de DAR" (o gatilho reavalia os aprovados).
  UPDATE public.categorias_risco
     SET apetite_declarado = 'pendente_dar', justificativa_dar = NULL
   WHERE apetite_declarado <> 'pendente_dar' OR justificativa_dar IS NOT NULL;

  -- 3. Quantos aprovados mudaram (de criticidade ou de estado).
  SELECT count(*)::integer INTO v_mudados
    FROM public.riscos AS r
   WHERE v_antes ? r.id::text
     AND (r.status_critico IS DISTINCT FROM v_antes ->> r.id::text
          OR r.status_fluxo <> 'aprovado');

  RETURN QUERY SELECT v_cats, v_mudados;
END;
$$;
-- Só o dono do banco (a própria migração) executa.
REVOKE EXECUTE ON FUNCTION public.fn_dar_converter_sem_portaria() FROM public, anon, authenticated, service_role;

-- A chamada, uma vez, no fim da migração, com o aviso do que mudou.
DO $$
DECLARE
  v_r      record;
  v_numero integer;
BEGIN
  SELECT * INTO v_r FROM public.fn_dar_converter_sem_portaria();
  SELECT m.numero INTO v_numero FROM public.dar_minutas AS m WHERE m.etapa = 'minuta';
  RAISE NOTICE 'LAC-08: % categorias voltaram a Pendente de DAR; % riscos aprovados reavaliados; a minuta nº % guarda os valores anteriores.',
    v_r.categorias, v_r.riscos_mudados, coalesce(v_numero::text, '(nenhuma)');
END;
$$;


-- ============================================================================
-- SEÇÃO 7 — Auditoria das quatro tabelas do rito
-- ============================================================================
-- Todas as outras tabelas de negócio já têm um gatilho que copia cada
-- INSERT/UPDATE/DELETE para `auditoria_log` (migração 20261115005). As tabelas
-- do rito entram na mesma trilha. Mesmo sendo imutáveis ou só mudando pelas
-- RPCs, a trilha mostra QUEM gravou cada passo (auth.uid()).
--
-- Definição vigente da função: migração 20261123002 (F9). Só mudam os ramos do
-- `registro_id`, que é uuid:
--   dar_minutas            → o `id` (uuid), como nas demais tabelas;
--   dar_portarias          → a chave é o `minuta_id` (uuid), então ele é o registro;
--   dar_rito_eventos       → o `id` é um contador (bigint): não cabe em uuid, fica NULL;
--   dar_minuta_categorias  → a chave é o par minuta + categoria, sem `id`: fica NULL.
-- Nos dois últimos, a linha inteira continua em `dados_novos` (com o `id` ou a
-- `categoria_id`), então nada se perde.
-- O `objeto_id` é NULO: o rito da DAR não pertence a um objeto de gestão de
-- riscos, e por isso só a CGOV lê essas linhas da trilha (mesma política de
-- categorias_risco).
-- Os gatilhos entram DEPOIS da conversão da seção 6: a conversão é um ato da
-- própria migração, sem usuário, e fica registrada no aviso (RAISE NOTICE).
CREATE OR REPLACE FUNCTION public.fn_registrar_auditoria()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_linha  jsonb;   -- a ficha (NEW em INSERT/UPDATE; OLD em DELETE)
  v_id     uuid;
  v_objeto uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_linha := to_jsonb(OLD);
  ELSE
    v_linha := to_jsonb(NEW);
  END IF;

  -- categorias_risco tem id numérico: não cabe em registro_id (uuid).
  -- kri_riscos e dar_minuta_categorias não têm id (a chave é um par).
  -- dar_rito_eventos tem id bigint (contador). dar_portarias tem como chave o minuta_id.
  IF TG_TABLE_NAME IN ('categorias_risco', 'kri_riscos', 'dar_minuta_categorias', 'dar_rito_eventos') THEN
    v_id := NULL;
  ELSIF TG_TABLE_NAME = 'dar_portarias' THEN
    v_id := (v_linha ->> 'minuta_id')::uuid;
  ELSE
    v_id := (v_linha ->> 'id')::uuid;
  END IF;

  -- Descobre o objeto de contexto. Se a consulta não achar nada, fica NULL.
  IF TG_TABLE_NAME = 'objetos_contexto' THEN
    v_objeto := v_id;
  ELSIF TG_TABLE_NAME IN ('riscos', 'indicadores_kri') THEN
    v_objeto := (v_linha ->> 'objeto_id')::uuid;
  ELSIF TG_TABLE_NAME IN ('controles_existentes', 'respostas_tratamento', 'kri_riscos') THEN
    SELECT r.objeto_id INTO v_objeto
      FROM public.riscos AS r
     WHERE r.id = (v_linha ->> 'risco_id')::uuid;
  ELSIF TG_TABLE_NAME IN ('medicoes_kri', 'alertas_kri') THEN
    SELECT k.objeto_id INTO v_objeto
      FROM public.indicadores_kri AS k
     WHERE k.id = (v_linha ->> 'kri_id')::uuid;
  END IF;

  INSERT INTO public.auditoria_log
    (tabela_afetada, registro_id, operacao, objeto_id, usuario_id, dados_anteriores, dados_novos)
  VALUES
    (TG_TABLE_NAME, v_id, TG_OP, v_objeto, auth.uid(),
     CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
     CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END);

  RETURN NULL;   -- gatilho AFTER: o valor de retorno é ignorado
END;
$$;

REVOKE EXECUTE ON FUNCTION public.fn_registrar_auditoria() FROM public, anon, authenticated;

CREATE TRIGGER trg_auditoria_dar_minutas
  AFTER INSERT OR UPDATE OR DELETE ON public.dar_minutas
  FOR EACH ROW EXECUTE FUNCTION public.fn_registrar_auditoria();
CREATE TRIGGER trg_auditoria_dar_minuta_categorias
  AFTER INSERT OR UPDATE OR DELETE ON public.dar_minuta_categorias
  FOR EACH ROW EXECUTE FUNCTION public.fn_registrar_auditoria();
CREATE TRIGGER trg_auditoria_dar_rito_eventos
  AFTER INSERT OR UPDATE OR DELETE ON public.dar_rito_eventos
  FOR EACH ROW EXECUTE FUNCTION public.fn_registrar_auditoria();
CREATE TRIGGER trg_auditoria_dar_portarias
  AFTER INSERT OR UPDATE OR DELETE ON public.dar_portarias
  FOR EACH ROW EXECUTE FUNCTION public.fn_registrar_auditoria();
