require('dotenv').config();
const venom = require('venom-bot');

// ID do grupo onde o bot vai operar
const notificationGroupId = '120363220294330138@g.us';

const groupMembers = new Set(); // Armazena os membros do grupo autorizado

// Função para sincronizar membros do grupo com a lista de contatos autorizados
async function syncGroupMembers(client) {
  try {
    console.log("🔄 Iniciando sincronização de membros do grupo...");

    const members = await client.getGroupMembers(notificationGroupId);

    if (!members || members.length === 0) {
      console.warn("⚠️ Nenhum participante encontrado no grupo.");
      return;
    }

    const memberIds = members.map(m => m.id._serialized);

    groupMembers.clear(); // Limpa o Set antes de adicionar novos membros
    memberIds.forEach(id => groupMembers.add(id)); // Adiciona os membros ao Set

    console.log(`✅ ${memberIds.length} membros encontrados e sincronizados:`);
    console.log(Array.from(groupMembers));

  } catch (error) {
    console.error("❌ Erro ao sincronizar membros do grupo:", error);
  }
}

// Função para verificar se um número está entre os membros do grupo
function isAuthorizedMember(phoneNumber) {
  console.log(`Verificando autorização para: ${phoneNumber}`);
  console.log(`Membros autorizados: ${Array.from(groupMembers)}`);
  return groupMembers.has(phoneNumber);
}

// Função de parsing de mensagens
function parseMessage(message) {
  const normalizedBody = message.body.replace(/\s+/g, ' ').trim();

  const lancamentoNotaPattern = /Lançamento de Cupom Fiscal\s+Cod:\s*(\d+)\s+Nome:\s*(.+?)\s+Data:\s*(\d{2}\/\d{2}\/\d{4})\s+Coo:\s*(\d+)\s+Operadora:\s*(.+?)\s+Ecf:\s*(\d+)\s+Valor:\s*(R\$\s*[\d,.]+)(?:\s+Observação:\s*([\s\S]*))?/i;
  const lancamentoNotinhaPattern = /Lançamento de Notinha Branca\s+Cod:\s*(\d+)\s+Nome:\s*(.+?)\s+Data:\s*(\d{2}\/\d{2}\/\d{4})\s+Valor:\s*(R\$\s*[\d,.]+)(?:\s+Observação:\s*([\s\S]*))?/i;
  const aumentoLimitePattern = /Aumento de Limite\s+Cod:\s*(\d+)\s+Nome:\s*(.+?)\s+Valor:\s*(R\$\s*[\d,.]+)\s+E-mail:\s*([\w.+-]+@[\w-]+\.[a-zA-Z0-9-.]+)/i;
  const adicionarSituacao70Pattern = /Adicionar Situação 70\s+Cod:\s*(\d+)\s+Nome:\s*(.+)/i;
  const removerSituacao70Pattern = /Remover Situação 70\s+Cod:\s*(\d+)\s+Nome:\s*(.+)/i;

  let responseMessage = '';
  let messageData = {};

  if (lancamentoNotaPattern.test(normalizedBody)) {
    const match = normalizedBody.match(lancamentoNotaPattern);
    messageData = {
      tipo: 'Lançamento de Cupom Fiscal',
      cod: match[1],
      nome: match[2].trim(),
      data: match[3],
      coo: match[4],
      operadora: match[5].trim(),
      ecf: match[6],
      valor: match[7],
      observacao: match[8] || ""
    };

    responseMessage = `Lançamento de Cupom Fiscal:\n\nCod: ${match[1]}\nNome: ${match[2]}\nData: ${match[3]}\nCoo: ${match[4]}\nOperadora: ${match[5]}\nEcf: ${match[6]}\nValor: ${match[7]}`;
    if (match[8]) responseMessage += `\nObservação: ${match[8]}`;

  } else if (lancamentoNotinhaPattern.test(normalizedBody)) {
    const match = normalizedBody.match(lancamentoNotinhaPattern);
    messageData = {
      tipo: 'Lançamento de Notinha Branca',
      cod: match[1],
      nome: match[2].trim(),
      data: match[3],
      valor: match[4],
      observacao: match[5] || ""
    };

    responseMessage = `Lançamento de Notinha Branca:\n\nCod: ${match[1]}\nNome: ${match[2]}\nData: ${match[3]}\nValor: ${match[4]}`;
    if (match[5]) responseMessage += `\nObservação: ${match[5]}`;

  } else if (aumentoLimitePattern.test(normalizedBody)) {
    const match = normalizedBody.match(aumentoLimitePattern);
    messageData = {
      tipo: 'Aumento de Limite',
      cod: match[1],
      nome: match[2].trim(),
      valor: match[3],
      email: match[4]
    };

    responseMessage = `Aumento de Limite:\n\nCod: ${match[1]}\nNome: ${match[2]}\nValor: ${match[3]}\nE-mail: ${match[4]}`;

  } else if (adicionarSituacao70Pattern.test(normalizedBody)) {
    const match = normalizedBody.match(adicionarSituacao70Pattern);
    messageData = {
      tipo: 'Adicionar Situação 70',
      cod: match[1],
      nome: match[2].trim()
    };

    responseMessage = `Adicionar Situação 70:\n\nCod: ${match[1]}\nNome: ${match[2]}`;

  } else if (removerSituacao70Pattern.test(normalizedBody)) {
    const match = normalizedBody.match(removerSituacao70Pattern);
    messageData = {
      tipo: 'Remover Situação 70',
      cod: match[1],
      nome: match[2].trim()
    };

    responseMessage = `Remover Situação 70:\n\nCod: ${match[1]}\nNome: ${match[2]}`;

  } else {
    responseMessage = 'Mensagem não reconhecida.';
  }

  return { responseMessage, messageData };
}

// Inicialização do Venom
venom.create({
  session: 'my-session',
  headless: 'new',
  browserArgs: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage'
  ]
}).then(async (client) => {
  console.log('✅ Bot inicializado com sucesso!');

  client.onStateChange((state) => {
    console.log("Status da conexão:", state);
  });

  client.onStreamChange((state) => {
    console.log("Status do stream:", state);
  });

  // Sincronizar membros do grupo
  await syncGroupMembers(client);

  // Re-sincronizar a cada 1 hora
  setInterval(async () => {
    await syncGroupMembers(client);
  }, 3600000);

  // Captura mensagens
  client.onMessage((message) => {
  console.log("🔥 Listener funcionando!", message.body);
});
}).catch((error) => {
  console.error('❌ Erro crítico ao criar o bot:', error);
});

// Saudação conforme horário
function obterSaudacao() {
  const hora = new Date().getHours();
  if (hora >= 5 && hora < 12) return "Bom dia";
  if (hora >= 12 && hora < 18) return "Boa tarde";
  return "Boa noite";
}
