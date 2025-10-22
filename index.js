require('dotenv').config();
const venom = require('venom-bot');
const { google } = require('googleapis');
const fs = require('fs');

const groupMembers = new Set(); // Armazena os membros do grupo autorizado

async function authenticateGoogleSheets() {
  console.log('🔑 Iniciando autenticação Google Sheets...');
  try {
    const credentials = JSON.parse(
      fs.readFileSync('C:/Users/y.mota/USBY/usb-bot/locked/key.json', 'utf-8')
    );
    console.log('✅ Credenciais Google carregadas com sucesso');

    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });

    const sheets = google.sheets({ version: 'v4', auth });
    console.log('✅ Google Sheets API inicializada');
    return sheets;
  } catch (error) {
    console.error('❌ ERRO na autenticação Google Sheets:', error);
    throw error;
  }
}

// Função atualizada para verificar se o contato é membro do grupo
async function checkContact(phoneNumber, client) {
  console.log(`🔍 VERIFICANDO CONTATO: ${phoneNumber}`);
  
  try {
    // Primeiro verifica se é membro do grupo
    console.log(`📋 Verificando se é membro autorizado do grupo...`);
    if (isAuthorizedMember(phoneNumber)) {
      console.log(`✅ AUTORIZADO - É membro do grupo: ${phoneNumber}`);
      // Vamos buscar o nome real do contato
      try {
        console.log(`🔍 Buscando informações do contato...`);
        const contactInfo = await client.getContact(phoneNumber);
        const contactName = contactInfo.name || contactInfo.pushname || phoneNumber;
        console.log(`📇 Nome encontrado: ${contactName}`);
        return {
          name: contactName,
          authorized: true
        };
      } catch (contactError) {
        console.error('⚠️ Erro ao buscar informações do contato:', contactError);
        return {
          name: phoneNumber,
          authorized: true
        };
      }
    }

    // Se não for membro do grupo, verifica se é um número autorizado manualmente
    console.log(`📋 Verificando lista de autorizados manualmente...`);
    const autorizadosManualmente = [
      "553432213147@c.us", // Adicione aqui números que devem ter acesso
      // Adicione outros números conforme necessário
    ];

    console.log(`📋 Lista manual: ${JSON.stringify(autorizadosManualmente)}`);

    if (autorizadosManualmente.includes(phoneNumber)) {
      console.log(`✅ AUTORIZADO - Está na lista manual: ${phoneNumber}`);
      // Aqui também devemos buscar o nome do contato
      try {
        console.log(`🔍 Buscando informações do contato autorizado manualmente...`);
        const contactInfo = await client.getContact(phoneNumber);
        const contactName = contactInfo.name || contactInfo.pushname || phoneNumber;
        console.log(`📇 Nome encontrado: ${contactName}`);
        return {
          name: contactName,
          authorized: true
        };
      } catch (contactError) {
        console.error('⚠️ Erro ao buscar informações do contato manual:', contactError);
        return {
          name: phoneNumber,
          authorized: true
        };
      }
    }

    console.log(`🔒 ACESSO NEGADO para número não autorizado: ${phoneNumber}`);
    return {
      name: phoneNumber,
      authorized: false
    };
  } catch (error) {
    console.error('❌ ERRO CRÍTICO ao verificar contato:', error);
    return {
      name: phoneNumber,
      authorized: false,
      error: true
    };
  }
}

// Função para cadastrar um novo contato (a ser usada manualmente quando necessário)
async function addNewContact(sheets, phoneNumber, name = 'DELIVERY') {
  console.log(`📝 TENTANDO CADASTRAR: ${name} - ${phoneNumber}`);
  const sheetId = '18akn_Oi_2L2IakzW-2_JUy6I88JhPmCKHnrXWg-cLic';
  const range = 'Contatos!A:B'; // Apenas as colunas A e B para verificar contatos

  try {
    console.log(`🔍 Verificando se contato já existe...`);
    // Obter contatos existentes
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: range,
    });

    const existingContacts = response.data.values || [];
    const existingNumbers = existingContacts.map(contact => contact[1]); // Assume que o número está na coluna B
    console.log(`📊 Contatos existentes: ${existingNumbers.length}`);

    // Verifica se o número já está cadastrado
    if (existingNumbers.includes(phoneNumber)) {
      console.log(`📌 CONTATO JÁ EXISTE: ${name} - ${phoneNumber}`);
      return false; // Não adiciona novamente
    }

    console.log(`➕ ADICIONANDO NOVO CONTATO...`);
    const newContact = [name, phoneNumber, new Date().toLocaleString()];

    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: 'Contatos!A:C',
      valueInputOption: 'USER_ENTERED',
      resource: { values: [newContact] },
    });

    console.log(`✅ CONTATO CADASTRADO COM SUCESSO: ${name} - ${phoneNumber}`);
    return true;
  } catch (error) {
    console.error('❌ ERRO AO CADASTRAR CONTATO:', error);
    return false;
  }
}

// Função para sincronizar membros do grupo com a lista de contatos autorizados
async function syncGroupMembers(client, sheets, notificationGroupId) {
  try {
    console.log(`🔄 INICIANDO SINCRONIZAÇÃO do grupo ${notificationGroupId}...`);
    const participants = await client.getGroupMembers(notificationGroupId);

    if (!participants || participants.length === 0) {
      console.log('⚠️ NENHUM PARTICIPANTE encontrado no grupo');
      return;
    }

    console.log(`📊 TOTAL DE PARTICIPANTES: ${participants.length}`);

    // Limpar set existente
    groupMembers.clear();
    console.log(`🗑️ Set de membros limpo`);

    // Adicionar todos os participantes ao set
    for (const participant of participants) {
      const memberNumber = participant.id.user + '@c.us';
      groupMembers.add(memberNumber);

      // Armazena mais detalhadamente as informações dos participantes para uso posterior
      const memberName = participant.name || participant.pushname || memberNumber;
      console.log(`👤 MEMBRO ADICIONADO: ${memberName} (${memberNumber})`);

      // Opcionalmente, você pode adicionar/atualizar na planilha também
      await addNewContact(sheets, memberNumber, memberName);
    }

    console.log(`✅ SINCRONIZAÇÃO CONCLUÍDA! ${groupMembers.size} membros autorizados.`);
    console.log(`📋 MEMBROS FINAIS: ${Array.from(groupMembers)}`);
  } catch (error) {
    console.error('❌ ERRO CRÍTICO na sincronização:', error);
    console.error('Detalhes completos do erro:', error.stack);
  }
}

// Função para verificar se um número está entre os membros do grupo
function isAuthorizedMember(phoneNumber) {
  console.log(`🔍 VERIFICANDO AUTORIZAÇÃO para: ${phoneNumber}`);
  console.log(`📋 MEMBROS AUTORIZADOS ATUAIS: [${Array.from(groupMembers).join(', ')}]`);
  const isAuthorized = groupMembers.has(phoneNumber);
  console.log(`🎯 RESULTADO DA VERIFICAÇÃO: ${isAuthorized ? 'AUTORIZADO' : 'NÃO AUTORIZADO'}`);
  return isAuthorized;
}

function parseMessage(message) {
  console.log(`🔤 INICIANDO PARSE da mensagem: "${message.body}"`);
  const normalizedBody = message.body.replace(/\s+/g, ' ').trim();
  console.log(`🔧 MENSAGEM NORMALIZADA: "${normalizedBody}"`);

  const lancamentoNotaPattern = /Lançamento de Cupom Fiscal\s+Cod:\s*(\d+)\s+Nome:\s*(.+?)\s+Data:\s*(\d{2}\/\d{2}\/\d{4})\s+Coo:\s*(\d+)\s+Operadora:\s*(.+?)\s+Ecf:\s*(\d+)\s+Valor:\s*(R\$\s*[\d,.]+)(?:\s+Observação:\s*([\s\S]*))?/i;
  const lancamentoNotinhaPattern = /Lançamento de Notinha Branca\s+Cod:\s*(\d+)\s+Nome:\s*(.+?)\s+Data:\s*(\d{2}\/\d{2}\/\d{4})\s+Valor:\s*(R\$\s*[\d,.]+)(?:\s+Observação:\s*([\s\S]*))?/i;
  const aumentoLimitePattern = /Aumento de Limite\s+Cod:\s*(\d+)\s+Nome:\s*(.+?)\s+Valor:\s*(R\$\s*[\d,.]+)\s+E-mail:\s*([\w.+-]+@[\w-]+\.[a-zA-Z0-9-.]+)/i;
  const adicionarSituacao70Pattern = /Adicionar Situação 70\s+Cod:\s*(\d+)\s+Nome:\s*(.+)/i;
  const removerSituacao70Pattern = /Remover Situação 70\s+Cod:\s*(\d+)\s+Nome:\s*(.+)/i;

  let responseMessage = '';
  let messageData = {};

  console.log(`🧪 TESTANDO padrões regex...`);

  if (lancamentoNotaPattern.test(normalizedBody)) {
    console.log(`✅ MATCH: Lançamento de Cupom Fiscal`);
    const match = normalizedBody.match(lancamentoNotaPattern);
    if (!match) {
      console.log(`❌ ERRO: Match falhou na captura`);
      return { responseMessage: 'Erro ao processar mensagem.', messageData: {} };
    }

    console.log(`📊 DADOS CAPTURADOS:`, match);
    messageData = {
      tipo: 'Lançamento de Cupom Fiscal',
      cod: match[1],
      nome: match[2].trim(),
      data: match[3],
      coo: match[4],
      operadora: match[5].trim(),
      ecf: match[6],
      valor: match[7],
      email: "",
      observacao: match[8] || "" // Campo opcional
    };

    responseMessage = `Lançamento de Cupom Fiscal:\n\nCod: ${match[1]}\nNome: ${match[2]}\nData: ${match[3]}\nCoo: ${match[4]}\nOperadora: ${match[5]}\nEcf: ${match[6]}\nValor: ${match[7]}`;

    // Adiciona observação se existir
    if (match[8]) {
      responseMessage += `\nObservação: ${match[8]}`;
    }
  } else if (lancamentoNotinhaPattern.test(normalizedBody)) {
    console.log(`✅ MATCH: Lançamento de Notinha Branca`);
    const match = normalizedBody.match(lancamentoNotinhaPattern);
    if (!match) {
      console.log(`❌ ERRO: Match falhou na captura`);
      return { responseMessage: 'Erro ao processar mensagem.', messageData: {} };
    }

    console.log(`📊 DADOS CAPTURADOS:`, match);
    messageData = {
      tipo: 'Lançamento de Notinha Branca',
      cod: match[1],
      nome: match[2].trim(),
      data: match[3],
      coo: "-",
      operadora: "-",
      ecf: "-",
      valor: match[4],
      email: "-",
      observacao: match[5] || "" // Campo opcional
    };

    responseMessage = `Lançamento de Notinha Branca:\n\nCod: ${match[1]}\nNome: ${match[2]}\nData: ${match[3]}\nValor: ${match[4]}`;

    // Adiciona observação se existir
    if (match[5]) {
      responseMessage += `\nObservação: ${match[5]}`;
    }
  } else if (aumentoLimitePattern.test(normalizedBody)) {
    console.log(`✅ MATCH: Aumento de Limite`);
    const match = normalizedBody.match(aumentoLimitePattern);
    if (!match) {
      console.log(`❌ ERRO: Match falhou na captura`);
      return { responseMessage: 'Erro ao processar mensagem.', messageData: {} };
    }

    console.log(`📊 DADOS CAPTURADOS:`, match);
    messageData = {
      tipo: 'Aumento de Limite',
      cod: match[1],
      nome: match[2].trim(),
      data: "-",
      coo: "-",
      operadora: "-",
      ecf: "-",
      valor: match[3],
      email: match[4]
    };

    responseMessage = `Aumento de Limite:\n\nCod: ${match[1]}\nNome: ${match[2]}\nValor: ${match[3]}\nE-mail: ${match[4]}`;
  } else if (adicionarSituacao70Pattern.test(normalizedBody)) {
    console.log(`✅ MATCH: Adicionar Situação 70`);
    const match = normalizedBody.match(adicionarSituacao70Pattern);
    if (!match) {
      console.log(`❌ ERRO: Match falhou na captura`);
      return { responseMessage: 'Erro ao processar mensagem.', messageData: {} };
    }

    console.log(`📊 DADOS CAPTURADOS:`, match);
    messageData = {
      tipo: 'Adicionar Situação 70',
      cod: match[1],
      nome: match[2].trim(),
      data: "-",
      coo: "-",
      operadora: "-",
      ecf: "-",
      valor: "-",
      email: "-"
    };

    responseMessage = `Adicionar Situação 70:\n\nCod: ${match[1]}\nNome: ${match[2]}`;
  } else if (removerSituacao70Pattern.test(normalizedBody)) {
    console.log(`✅ MATCH: Remover Situação 70`);
    const match = normalizedBody.match(removerSituacao70Pattern);
    if (!match) {
      console.log(`❌ ERRO: Match falhou na captura`);
      return { responseMessage: 'Erro ao processar mensagem.', messageData: {} };
    }

    console.log(`📊 DADOS CAPTURADOS:`, match);
    messageData = {
      tipo: 'Remover Situação 70',
      cod: match[1],
      nome: match[2].trim(),
      data: "-",
      coo: "-",
      operadora: "-",
      ecf: "-",
      valor: "-",
      email: "-"
    };

    responseMessage = `Remover Situação 70:\n\nCod: ${match[1]}\nNome: ${match[2]}`;
  } else {
    console.log(`❌ NENHUM PADRÃO RECONHECIDO na mensagem`);
    responseMessage = 'Mensagem não reconhecida.';
    messageData = {};
  }

  console.log(`📤 RESULTADO DO PARSE:`, {responseMessage, messageData});
  return { responseMessage, messageData };
}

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
  console.log('✅ BOT INICIALIZADO COM SUCESSO!');

  // Inicializar Google Sheets
  console.log('🔄 Inicializando Google Sheets...');
  const sheets = await authenticateGoogleSheets();

  // Variáveis globais
  const notificationGroupId = '120363220294330138@g.us'; // Grupo Lançamento de Notas
  const gruposBloqueados = [notificationGroupId]; // Grupos onde o bot NÃO processa mensagens
  const numeroDelivery = "553432213147"; // Número do delivery para encaminhamento

  console.log(`📋 CONFIGURAÇÕES:`, {
    notificationGroupId,
    gruposBloqueados,
    numeroDelivery
  });

  // Sincronizar membros do grupo imediatamente após a inicialização
  console.log('🔄 Iniciando primeira sincronização...');
  await syncGroupMembers(client, sheets, notificationGroupId);

  // Configurar sincronização periódica (a cada 1 hora, por exemplo)
  console.log('⏰ Configurando sincronização periódica...');
  setInterval(async () => {
    console.log('🕐 SINCRONIZAÇÃO AUTOMÁTICA INICIADA...');
    await syncGroupMembers(client, sheets, notificationGroupId);
  }, 3600000); // 1 hora em milissegundos

  // VERSÃO CORRIGIDA PARA VENOM 5.3.0 - Tenta múltiplos listeners
  console.log('🎯 CONFIGURANDO LISTENERS DE MENSAGEM...');
  
  // Método 1: onMessage sem async
  client.onMessage((message) => {
    console.log('\n=== 📨 NOVA MENSAGEM (onMessage) ===');
    processMessage(message, client, sheets, notificationGroupId, gruposBloqueados);
  });

  // Método 2: onAnyMessage como fallback
  if (typeof client.onAnyMessage === 'function') {
    client.onAnyMessage((message) => {
      console.log('\n=== 📨 NOVA MENSAGEM (onAnyMessage) ===');
      processMessage(message, client, sheets, notificationGroupId, gruposBloqueados);
    });
  }

  // Método 3: Listener de estados para debug
  client.onStateChange((state) => {
    console.log('🔄 MUDANÇA DE ESTADO:', state);
  });

  console.log('✅ TODOS OS LISTENERS CONFIGURADOS!');

}).catch((error) => {
  console.error('❌ ERRO CRÍTICO ao criar o bot:', error);
  console.error('📋 Stack trace completo:', error.stack);
});

// Função separada para processar mensagens
async function processMessage(message, client, sheets, notificationGroupId, gruposBloqueados) {
  console.log(`📍 DE: ${message.from}`);
  console.log(`📄 CONTEÚDO: "${message.body}"`);
  console.log(`👥 É GRUPO: ${message.isGroupMsg}`);
  console.log(`🏷️ TIPO: ${message.type}`);
  
  try {
    // Verifica se a mensagem veio de um grupo bloqueado
    console.log(`🚫 Verificando grupos bloqueados...`);
    console.log(`📋 Lista de bloqueados: [${gruposBloqueados.join(', ')}]`);
    
    if (message.isGroupMsg && gruposBloqueados.includes(message.from)) {
      console.log(`🚫 MENSAGEM IGNORADA - Veio do grupo bloqueado: ${message.from}`);
      return; // Sai da função sem processar
    }
    console.log(`✅ GRUPO PERMITIDO ou mensagem privada`);

    if (message.body) {
      console.log(`📩 PROCESSANDO mensagem de ${message.from}: ${message.body}`);

      // Verificar se o contato é membro do grupo (autorizado)
      console.log(`🔍 Iniciando verificação de autorização...`);
      const contactInfo = await checkContact(message.from, client);
      console.log(`📋 RESULTADO DA VERIFICAÇÃO:`, contactInfo);

      // Se o contato não estiver autorizado, envia mensagem de redirecionamento
      if (!contactInfo.authorized) {
        console.log(`❗ CONTATO NÃO AUTORIZADO: ${message.from}`);

        // Mensagem informando que não está autorizado
        console.log(`📤 Enviando mensagem de não autorização...`);
        await client.sendText(message.from,
          `Olá! Este número não está autorizado a utilizar este sistema. 😊\n\n` +
          `Se você está procurando pelo delivery do União Supermercados, por favor use o número oficial:`
        );

        // Método 1: Enviar vCard usando método correto da API atual
        console.log(`📇 Tentando enviar vCard (método 1)...`);
        try {
          const vcard = `BEGIN:VCARD
VERSION:3.0
FN:União Delivery
TEL;type=CELL;type=VOICE;waid=553433213147:+55 34 3321-3147
END:VCARD`;

          await client.sendVCard(
            message.from,  // destino
            vcard,         // conteúdo do vCard
            'União Delivery' // nome de exibição
          );
          console.log('✅ vCard enviado com sucesso (método 1)');
        } catch (vcardError) {
          console.error('❌ ERRO ao enviar vCard (método 1):', vcardError);

          // Método 2: Alternativa - tentar com outra função da API
          console.log(`📇 Tentando vCard método 2...`);
          try {
            await client.sendContactVcard(
              message.from,       // destino
              '553433213147@c.us', // contato (com @c.us)
              'União Delivery'    // nome de exibição
            );
            console.log('✅ vCard enviado com sucesso (método 2)');
          } catch (vcardError2) {
            console.error('❌ ERRO ao enviar vCard (método 2):', vcardError2);

            // Método 3: Enviar apenas o contato como texto se tudo falhar
            console.log(`📱 Enviando fallback em texto...`);
            await client.sendText(
              message.from,
              `Para delivery, adicione este contato: +55 34 3321-3147`
            );
            console.log('⚠️ Enviou apenas texto do contato como fallback');
          }
        }

        console.log(`🔚 PROCESSAMENTO ENCERRADO - Usuário não autorizado`);
        return; // Encerra o processamento da mensagem
      }

      console.log(`✅ USUÁRIO AUTORIZADO! Processando mensagem...`);
      
      // O restante do código permanece igual...
      console.log(`🔤 Iniciando parse da mensagem...`);
      const { responseMessage, messageData } = parseMessage(message);
      console.log(`📤 RESULTADO DO PARSE:`, {responseMessage, messageData});

      if (messageData.tipo) {
        console.log(`✅ MENSAGEM RECONHECIDA! Tipo: ${messageData.tipo}`);
        
        const registroId = Math.floor(100000 + Math.random() * 900000);
        console.log(`🆔 ID GERADO: ${registroId}`);

        // Resposta mais humanizada com o nome do contato
        const saudacao = obterSaudacao();
        console.log(`👋 SAUDAÇÃO: ${saudacao}`);
        
        console.log(`📤 Enviando confirmação para usuário...`);
        client.sendText(message.from,
          `✅ ${saudacao}, ${contactInfo.name}! Sua solicitação foi recebida com sucesso.\n\n` +
          `Seu ID de registro é: #${registroId}\n\n` +
          `Em breve nossa equipe irá processar seu pedido. Obrigado! 😊`
        );

        // Envia notificação para o grupo com informações mais detalhadas
        console.log(`📢 Enviando notificação para o grupo...`);
        client.sendText(notificationGroupId,
          `📢 *Novo ${messageData.tipo} registrado!* \n\n` +
          `👤 *Solicitante:* ${contactInfo.name}\n` +
          `🆔 *ID do Registro:* #${registroId}\n\n` +
          `${responseMessage}`
        );

        // Opcional: Armazenar no Google Sheets
        // await storeMessageInSheet(sheets, messageData, contactInfo.name, registroId);
        console.log(`✅ PROCESSAMENTO CONCLUÍDO COM SUCESSO!`);
        
      } else {
        // Log de mensagens não reconhecidas
        console.log(`❓ MENSAGEM NÃO RECONHECIDA: ${message.body}`);

        // Mensagem de ajuda personalizada e mais amigável
        const saudacao = obterSaudacao();
        console.log(`👋 SAUDAÇÃO PARA AJUDA: ${saudacao}`);
        
        const helpMessage = `${saudacao}, ${contactInfo.name}! 🤖 \n\n` +
          `Parece que sua mensagem não está no formato que consigo processar. \n\n` +
          `Para que eu possa ajudar, envie sua solicitação em um dos seguintes formatos:\n\n` +
          `📝 *Lançamento de Cupom Fiscal*\n` +
          `📝 *Lançamento de Notinha Branca*\n` +
          `📈 *Aumento de Limite*\n` +
          `🔄 *Adicionar/Remover Situação 70*\n\n` +
          `Precisa de mais ajuda? Entre em contato com o Yan: (34) 99963-0454 📞`;

        console.log(`📤 Enviando mensagem de ajuda...`);
        client.sendText(message.from, helpMessage);
        console.log(`✅ MENSAGEM DE AJUDA ENVIADA!`);
      }
    } else {
      console.log(`⚠️ MENSAGEM SEM CONTEÚDO (body vazio)`);
    }
  } catch (error) {
    console.error('❌ ERRO CRÍTICO no processamento da mensagem:', error);
    console.error('📋 Stack trace completo:', error.stack);
    
    // Adiciona tratamento de erro para enviar mensagem ao usuário
    try {
      console.log(`📤 Enviando mensagem de erro para usuário...`);
      client.sendText(message.from, 'Desculpe, ocorreu um erro no processamento da sua mensagem. Por favor, tente novamente mais tarde ou contate nosso suporte.');
      console.log(`✅ Mensagem de erro enviada`);
    } catch (sendError) {
      console.error('❌ ERRO ao enviar mensagem de erro:', sendError);
    }
  }
  console.log(`=== 🏁 FIM DO PROCESSAMENTO ===\n`);
}

// Função para obter saudação de acordo com o horário
function obterSaudacao() {
  const hora = new Date().getHours();
  console.log(`🕐 Hora atual: ${hora}h`);

  if (hora >= 5 && hora < 12) {
    return "Bom dia";
  } else if (hora >= 12 && hora < 18) {
    return "Boa tarde";
  } else {
    return "Boa noite";
  }
}