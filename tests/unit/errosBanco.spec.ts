/**
 * Testes do tradutor de erros do banco: nenhuma mensagem técnica pode chegar à tela.
 */
import { describe, it, expect } from 'vitest';
import { traduzirErroBanco, ErroRadar, MENSAGEM_REDE } from '../../src/services/dados/errosBanco';
import { MENSAGEM_TRAVA_CRITICO, MENSAGEM_TRAVA_KRI } from '../../src/utils/travaRiscoCritico';

describe('traduzirErroBanco', () => {
  it('traduz a trava da ficha', () => {
    const e = traduzirErroBanco({
      code: '55000',
      message: 'RADAR: a ficha do risco RADAR-DEMO-CT está travada (estado "em_validacao_cg"): não é possível alterar o risco.',
    });
    expect(e.tipo).toBe('estado');
    expect(e.message).toBe('Este risco está em validação ou homologação e não pode ser editado agora. Peça à chefia que o devolva para ajuste.');
  });

  it('traduz a trava do risco crítico (LAC-13, código 23514)', () => {
    // Mensagem do banco (migração 20261122002) ao enviar ficha crítica com "Aceitar".
    const e = traduzirErroBanco({
      code: '23514',
      message: 'RADAR: o risco RADAR-2026-004 é crítico (fora do apetite da DAR ou com DAR pendente) e precisa de tratamento: a estratégia "Aceitar" não é permitida.',
    });
    expect(e.message).toBe(MENSAGEM_TRAVA_CRITICO);
    expect(e.tipo).toBe('validacao');
    // A variante de validar/homologar ("Devolva a ficha...") cai na mesma frase.
    expect(traduzirErroBanco({
      code: '23514',
      message: 'RADAR: o risco RADAR-2026-004 é crítico (fora do apetite da DAR ou com DAR pendente) e precisa de tratamento: falta uma ação de tratamento (5W2H). Devolva a ficha à unidade para ajuste.',
    }).message).toBe(MENSAGEM_TRAVA_CRITICO);
    // LAC-03: ligação de KRI entre objetos.
    const cruzado = traduzirErroBanco({
      code: '23514',
      message: 'RADAR: o KRI só pode ser ligado a riscos do mesmo objeto de gestão de riscos.',
    });
    expect(cruzado.message).toMatch(/^O KRI só pode ser ligado a riscos do mesmo objeto/);
    expect(cruzado.tipo).toBe('validacao');
    // 3º motivo (LAC-03): falta KRI completo.
    expect(traduzirErroBanco({
      code: '23514',
      message: 'RADAR: o risco RADAR-2026-004 é crítico (fora do apetite da DAR ou com DAR pendente) e precisa de tratamento: falta um KRI completo (nome, fórmula, fonte, periodicidade, limite de alerta e responsável).',
    }).message).toBe(MENSAGEM_TRAVA_KRI);
  });

  it('cai no código quando o trecho é desconhecido', () => {
    const e = traduzirErroBanco({ code: '42501', message: 'new row violates row-level security policy for table "riscos"' });
    expect(e.message).toBe('Você não tem permissão para esta ação.');
    expect(e.message).not.toContain('row-level');
    expect(e.tipo).toBe('permissao');
  });

  it('traduz pelos códigos 55000, 22023 e P0002', () => {
    expect(traduzirErroBanco({ code: '55000', message: 'x' }).message).toBe('O risco mudou de situação. Atualize a página e tente de novo.');
    expect(traduzirErroBanco({ code: '22023', message: 'x' }).message).toBe('Informe o motivo.');
    expect(traduzirErroBanco({ code: 'P0002', message: 'x' }).message).toBe('Risco não encontrado.');
  });

  it('RADAR: desconhecido mostra o texto sem o prefixo', () => {
    expect(traduzirErroBanco({ code: 'XX000', message: 'RADAR: algo novo aconteceu.' }).message).toBe('Algo novo aconteceu.');
  });

  it('esconde texto técnico sem prefixo RADAR e sem código conhecido', () => {
    expect(traduzirErroBanco({ message: 'duplicate key value violates unique constraint' }).message).not.toMatch(/duplicate/);
  });

  it('falha de rede', () => {
    const e = traduzirErroBanco(new TypeError('Failed to fetch'));
    expect(e.tipo).toBe('rede');
    expect(e.message).toBe('Não foi possível falar com o RADAR. Verifique sua conexão e tente de novo.');
    expect(e.message).toBe(MENSAGEM_REDE);
  });

  it('ErroRadar volta igual', () => {
    const original = new ErroRadar('já limpo', 'validacao');
    expect(traduzirErroBanco(original)).toBe(original);
  });

  it('TypeError que não é de rede vira desconhecido com a frase genérica', () => {
    const e = traduzirErroBanco(new TypeError("Cannot read properties of undefined (reading 'x')"));
    expect(e.tipo).toBe('desconhecido');
    expect(e.message).not.toContain('Cannot read');
    expect(e.message).toMatch(/^Não foi possível concluir a operação/);
  });

  it('distingue a trava de exclusão da trava de edição', () => {
    const e = traduzirErroBanco({
      code: '55000',
      message: 'RADAR: a ficha do risco X está travada (estado "em_validacao_cg"): não é possível excluir o risco enquanto ele está em validação ou homologação. Peça à chefia que devolva o risco para ajuste.',
    });
    expect(e.message).toContain('não pode ser excluído agora');
  });

  it('distingue as duas variantes de reabertura por alteração', () => {
    const semChefia = traduzirErroBanco({ code: '55000', message: 'RADAR: a alteração reabriria o risco X para validação, mas não há chefia acima de quem alterou para validá-lo (quem altera não valida a própria mudança). Procure a CGOV.' });
    const homologa = traduzirErroBanco({ code: '55000', message: 'RADAR: a alteração reabriria o risco X (que exige homologação) para validação, mas quem altera é o titular da unidade que o homologaria (ex.: o Presidente não homologa o próprio risco). Peça a outro servidor da unidade que faça a alteração.' });
    expect(homologa.message).toContain('você é quem o homologaria');
    expect(semChefia.message).not.toBe(homologa.message);
  });

  it('traduz a recusa de mudar status_fluxo direto', () => {
    const e = traduzirErroBanco({ code: '42501', message: 'RADAR: o status_fluxo do risco X não pode ser alterado diretamente (de "a" para "b"). Use as ações do fluxo.' });
    expect(e.message).toBe('A situação do risco só muda pelas ações do fluxo (enviar, validar, homologar, devolver).');
  });

  it('dicionário cobre todas as mensagens RADAR: do fluxo', () => {
    // Trechos fixos copiados das migrações 20261115004, 20261116001, 20261116002 e 20261116004.
    const mensagens = [
      // enviar_para_validacao
      'RADAR: só a unidade dona do risco X pode enviá-lo para validação.',
      'RADAR: estado não permite enviar o risco X para validação (está em "y"; só se envia rascunho ou devolvido).',
      'RADAR: a unidade do risco X não tem chefia imediata acima dela na árvore; não há quem valide. Procure a CGOV.',
      'RADAR: não há quem valide o risco X: quem envia é o titular da chefia imediata e não existe nível acima na árvore (quem envia não valida o próprio risco). Procure a CGOV.',
      'RADAR: o risco X exige homologação, mas a unidade não tem Gerência Regional, Diretoria ou Presidência acima dela. Procure a CGOV.',
      'RADAR: o risco X exige homologação e quem envia é o titular da unidade que o homologaria (ex.: o Presidente não homologa o próprio risco). Peça a outro servidor.',
      // validar_risco
      'RADAR: não há quem valide o risco X: não existe chefia acima de quem o enviou (quem envia não valida o próprio risco). Procure a CGOV.',
      'RADAR: só o titular da chefia que valida o risco X pode validá-lo (quem enviou o risco não o valida).',
      'RADAR: estado não permite validar o risco X (está em "y"; só se valida risco em validação). Ele pode já ter sido validado por outro titular.',
      'RADAR: o risco X exige homologação, mas quem o enviou é o titular da unidade que o homologaria (ex.: o Presidente). Devolva a ficha.',
      // reabertura por alteração
      'RADAR: a alteração reabriria o risco X para validação, mas não há chefia acima de quem alterou para validá-lo. Procure a CGOV.',
      'RADAR: a alteração reabriria o risco X (que exige homologação) para validação, mas quem altera é o titular da unidade que o homologaria (ex.: o Presidente não homologa o próprio risco). Peça a outro servidor da unidade que faça a alteração.',
      'RADAR: o status_fluxo do risco X não pode ser alterado diretamente (de "a" para "b"). Use as ações do fluxo de aprovação.',
      // homologar_risco
      'RADAR: só o titular da Gerência Regional, da Diretoria ou da Presidência responsável pode homologar o risco X.',
      'RADAR: estado não permite homologar o risco X (está em "y"; só se homologa risco em homologação).',
      // devolver_risco
      'RADAR: informe o motivo da devolução (é obrigatório).',
      'RADAR: estado não permite devolver o risco X (está em "y"; só se devolve risco em validação ou homologação).',
      'RADAR: o risco X não tem quem o valide ou homologue neste estado; só a CGOV pode devolvê-lo à unidade.',
      'RADAR: só o titular que valida ou homologa o risco X neste estado pode devolvê-lo.',
      // assumir_risco_preliminar
      'RADAR: só o titular ou um gestor da unidade do risco X pode assumi-lo.',
      'RADAR: estado não permite assumir o risco X (está em "y"; só se assume risco preliminar da CGOV).',
      // reatribuir_objeto e regras_objeto_contexto
      'RADAR: a unidade está inativa; não é possível criar objeto nela nem reatribuir objeto para ela',
      'RADAR: o processo da cadeia de valor está inativo; novos vínculos só aceitam processo ativo',
      'RADAR: sem processo vinculado, só a CGOV define o supervisor do objeto',
      'RADAR: só a CGOV reatribui objeto de unidade inativa',
      'RADAR: objeto não encontrado',
      'RADAR: só objetos de unidade inativa podem ser reatribuídos',
      'RADAR: a unidade de destino não existe ou está inativa',
      // "não encontrado" dos riscos
      'RADAR: risco X não encontrado.',
      // travas
      'RADAR: o risco X está em_validacao_cg e faz parte do Plano de Gestão de Riscos: não pode ser excluído (só se exclui risco em rascunho).',
      'RADAR: a ficha do risco X está travada (estado "y"): não é possível excluir o risco enquanto ele está em validação ou homologação.',
    ];
    const genericas = new Set<string>();
    for (const message of mensagens) {
      const e = traduzirErroBanco({ code: 'P0001', message });
      // Frase própria do dicionário: nunca a genérica nem o texto original.
      expect(e.message, message).not.toMatch(/^Não foi possível concluir a operação/);
      expect(e.message, message).not.toContain('RADAR:');
      expect(e.tipo, message).not.toBe('desconhecido');
      genericas.add(e.message);
    }
    expect(genericas.size).toBeGreaterThan(20);
  });
});

describe('mensagens 22023 da migração 20261117001 (ficha e ações)', () => {
  // Cópia das partes fixas de cada RAISE EXCEPTION 'RADAR:...' que usa 22023.
  const mensagens = [
    'RADAR: no máximo 1000 riscos por consulta de ações.',
    'RADAR: a ficha do risco deve ser um objeto JSON.',
    'RADAR: "controles" da ficha deve ser uma lista.',
    'RADAR: a ficha traz um controle, resposta ou KRI que não pertence ao risco RADAR-DEMO-CT.',
  ];
  it.each(mensagens)('%s não vira "Informe o motivo." nem a frase genérica', (message) => {
    const e = traduzirErroBanco({ code: '22023', message });
    expect(e.message).not.toBe('Informe o motivo.');
    expect(e.message).not.toBe('Não foi possível concluir a operação agora. Tente de novo; se persistir, procure a CGOV.');
    expect(e.message).not.toMatch(/JSON|RADAR:/);
  });
  it('controle removido durante a edição é erro de estado', () => {
    expect(traduzirErroBanco({ code: '22023', message: mensagens[3] }).tipo).toBe('estado');
  });
});

describe('mensagens 23514 da migração 20261122001 (categorias e subcategorias)', () => {
  // Cópia fiel do RAISE EXCEPTION de fn_exige_subcategoria (o % vira o nome da
  // categoria). O código é 23514 (check_violation), que no plano B por código
  // viraria a frase genérica "Algum campo está fora dos valores permitidos".
  const mensagem = 'RADAR: risco da categoria Integridade exige uma das subcategorias do Quadro 3.';

  it('rascunho da Integridade sem subcategoria vira frase legível, não a genérica do 23514', () => {
    const e = traduzirErroBanco({ code: '23514', message: mensagem });
    expect(e.message).toBe(
      'Risco da categoria Integridade precisa de uma das 6 subcategorias do Quadro 3. Escolha a subcategoria na etapa da categoria.'
    );
    expect(e.message).not.toMatch(/fora dos valores permitidos|RADAR:/);
    expect(e.tipo).toBe('validacao');
  });

  it('CHECK sem prefixo RADAR continua na frase genérica do 23514', () => {
    const e = traduzirErroBanco({ code: '23514', message: 'new row for relation "categorias_risco" violates check constraint' });
    expect(e.message).toBe('Algum campo está fora dos valores permitidos. Revise o preenchimento.');
  });
});

describe('traduzirErroComunicacao (LAC-04)', () => {
  const trad = async (e: unknown) => (await import('../../src/services/dados/errosBanco')).traduzirErroComunicacao(e);

  it('repassa a mensagem P0001 conhecida, com o tipo pelo prefixo', async () => {
    const e = await trad({ code: 'P0001', message: 'Este alerta já foi comunicado' });
    expect(e.message).toBe('Este alerta já foi comunicado');
    expect(e.tipo).toBe('estado');
  });

  it('repassa mensagem P0001 fora da lista, intacta, com tipo desconhecido', async () => {
    const e = await trad({ code: 'P0001', message: 'As ligações da comunicação são imutáveis' });
    expect(e.message).toBe('As ligações da comunicação são imutáveis');
    expect(e.tipo).toBe('desconhecido');
  });

  it('repassa "O alerta não pôde ser encerrado"', async () => {
    const m = 'O alerta não pôde ser encerrado; a comunicação não foi gravada';
    expect((await trad({ code: 'P0001', message: m })).message).toBe(m);
  });

  it('42501 "Sem permissão" chega como permissão', async () => {
    const e = await trad({ code: '42501', message: 'Sem permissão para comunicar por esta unidade' });
    expect(e.message).toBe('Sem permissão para comunicar por esta unidade');
    expect(e.tipo).toBe('permissao');
  });

  it('23514 dos CHECK de supre vira a mensagem em português', async () => {
    for (const nome of ['comunicacoes_cgov_supre_so_alerta', 'comunicacoes_cgov_supre_valores']) {
      const e = await trad({ code: '23514', message: `new row violates check constraint "${nome}"` });
      expect(e.message).toBe('Só a comunicação de alerta de KRI pode suprir as hipóteses I, II e III');
      expect(e.tipo).toBe('validacao');
    }
  });

  it('erro técnico (23505) não vaza texto em inglês: vira o texto genérico', async () => {
    const e = await trad({ code: '23505', message: 'duplicate key value violates unique constraint "x"' });
    expect(e.message).toBe('Já existe um registro com estes dados.');
  });
});

// P-1 (fim da Fase 3): as travas de exclusão das migrações 20261123002 (LAC-03) e
// 20261123003 (LAC-04) escrevem a frase em português SEM o prefixo "RADAR:" (código
// P0001). Antes, a pessoa via só a frase genérica. Cópias fiéis dos RAISE EXCEPTION.
describe('travas de exclusão do alerta e da comunicação (P0001 sem "RADAR:")', () => {
  it.each([
    ['Este risco foi citado em uma comunicação à CGOV e não pode ser apagado', 'Este risco foi citado em uma comunicação à CGOV e não pode ser apagado: a comunicação é um registro permanente.'],
    ['Esta leitura abriu um alerta do KRI e não pode ser apagada', 'Esta leitura abriu um alerta do KRI e não pode ser apagada: ela é a prova do prazo do alerta. Para corrigir, registre uma leitura nova.'],
    ['Esta leitura abriu um alerta do KRI e não pode mudar de KRI', 'Esta leitura abriu um alerta do KRI e não pode passar para outro KRI. Registre uma leitura nova no KRI certo.'],
    ['Este KRI tem alerta já comunicado à CGOV e não pode ser apagado', 'Este KRI tem alerta já comunicado à CGOV e não pode ser apagado: a comunicação é um registro permanente.'],
    ['Este KRI tem alerta em aberto: comunique à CGOV antes de apagar', 'Este KRI tem alerta em aberto: comunique o alerta à CGOV antes de apagar o KRI.'],
  ])('"%s" vira frase própria (tipo estado), não a genérica', (message, esperada) => {
    const e = traduzirErroBanco({ code: 'P0001', message });
    expect(e.message).toBe(esperada);
    expect(e.tipo).toBe('estado');
  });

  it('outra mensagem P0001 sem prefixo continua escondida (frase genérica)', () => {
    const e = traduzirErroBanco({ code: 'P0001', message: 'algo técnico em inglês' });
    expect(e.message).toMatch(/^Não foi possível concluir a operação/);
  });
});

describe('traduzirErroBanco — rito da DAR (LAC-08)', () => {
  // As RPCs do rito usam 22023 e 55000, que no plano B por código virariam
  // "Informe o motivo." e "O risco mudou de situação": por isso elas têm lista própria.
  it.each([
    ['42501', 'RADAR: somente a CGOV registra o rito da DAR.', 'Somente a CGOV registra o rito da DAR.', 'permissao'],
    ['22023', 'RADAR: informe o número da portaria.', 'Informe o número da portaria.', 'validacao'],
    ['22023', 'RADAR: a data da portaria não pode ser futura.', 'A data da portaria não pode ser futura.', 'validacao'],
    ['22023', 'RADAR: a data da portaria não pode ser anterior à do passo anterior (10/03/2026).',
      'A data da portaria não pode ser anterior à do passo anterior (10/03/2026).', 'validacao'],
    ['22023', 'RADAR: informe o motivo da retificação.', 'Informe o motivo da retificação.', 'validacao'],
    ['55000', 'RADAR: A minuta foi encaminhada ao CTGRIC e está só para leitura.',
      'A minuta foi encaminhada ao CTGRIC e está só para leitura.', 'estado'],
    ['55000', 'RADAR: não é possível registrar a portaria: a minuta está na etapa "no CIG".',
      'Não é possível registrar a portaria: a minuta está na etapa "no CIG".', 'estado'],
    ['55000', 'RADAR: não há minuta aprovada pelo CIG aguardando portaria (a última já foi publicada). Atualize a página.',
      'Não há minuta aprovada pelo CIG aguardando portaria (a última já foi publicada). Atualize a página.', 'estado'],
    ['P0002', 'RADAR: não há minuta da DAR em andamento.', 'Não há minuta da DAR em andamento.', 'estado'],
  ])('%s %s', (code, message, frase, tipo) => {
    const e = traduzirErroBanco({ code, message });
    expect(e.message).toBe(frase);
    expect(e.tipo).toBe(tipo);
  });

  it('o "Informe o motivo da devolução" do fluxo continua como era', () => {
    expect(traduzirErroBanco({ code: '22023', message: 'RADAR: informe o motivo da devolução (é obrigatório).' }).message)
      .toBe('Informe o motivo da devolução.');
  });
});
