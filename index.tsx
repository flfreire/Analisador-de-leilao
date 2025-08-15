
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI, Type } from "@google/genai";

// --- Configuration ---
const API_KEY = process.env.API_KEY;

// --- DOM Elements ---
const dom = {
    uploadSection: document.getElementById('uploadSection') as HTMLElement,
    uploadArea: document.getElementById('uploadArea') as HTMLElement,
    fileInput: document.getElementById('fileInput') as HTMLInputElement,
    uploadText: document.querySelector('.upload-text') as HTMLParagraphElement,
    analyzeBtn: document.getElementById('analyzeBtn') as HTMLButtonElement,

    processingSection: document.getElementById('processingSection') as HTMLElement,
    processingStatus: document.getElementById('processingStatus') as HTMLParagraphElement,
    
    errorSection: document.getElementById('errorSection') as HTMLElement,
    errorMessage: document.getElementById('errorMessage') as HTMLParagraphElement,
    tryAgainBtn: document.getElementById('tryAgainBtn') as HTMLButtonElement,

    reportSection: document.getElementById('reportSection') as HTMLElement,
    reportContent: document.getElementById('reportContent') as HTMLElement,
    newAnalysisBtn: document.getElementById('newAnalysisBtn') as HTMLButtonElement,

    toast: document.getElementById('toast') as HTMLElement,
};

// --- State ---
let currentFile: File | null = null;

// --- Initialization ---
if (!API_KEY) {
    showError('A chave de API não foi configurada. A aplicação não pode funcionar.');
} else {
    setupEventListeners();
}

// --- Gemini AI Setup ---
const ai = new GoogleGenAI({ apiKey: API_KEY });

const reportSchema = {
    type: Type.OBJECT,
    properties: {
        resumoImovel: {
            type: Type.STRING,
            description: "Resumo conciso do imóvel: tipo (apartamento, casa, etc.), localização (endereço, bairro, cidade), e características principais (área, quartos, vagas)."
        },
        detalhesLeilao: {
            type: Type.STRING,
            description: "Detalhes do leilão: datas e horários (1º e 2º pregão, se houver), valor de avaliação, lance inicial, comissão do leiloeiro, e condições de pagamento (à vista, parcelado, uso de FGTS)."
        },
        situacaoJuridica: {
            type: Type.STRING,
            description: "Análise da situação legal do imóvel: dívidas (condomínio, IPTU), ônus (hipotecas, penhoras), existência de disputas judiciais, situação da matrícula no cartório e status de ocupação (ocupado ou desocupado)."
        },
        oportunidades: {
            type: Type.STRING,
            description: "Fatores positivos e vantagens competitivas: potencial de valorização, desconto em relação ao mercado, localização estratégica, características únicas do imóvel."
        },
        riscos: {
            type: Type.STRING,
            description: "Análise de riscos: jurídicos (ação de anulação, direitos de terceiros), estruturais (necessidade de reformas), logísticos (dificuldade de desocupação) e de mercado (baixa liquidez)."
        },
        recomendacoesFinais: {
            type: Type.STRING,
            description: "Conclusão e recomendação final: Indicar se a participação é recomendada. Sugerir uma faixa de lance máximo, justificando com base no ROI esperado, custos totais e riscos. Fornecer os próximos passos para o investidor."
        }
    },
    required: ["resumoImovel", "detalhesLeilao", "situacaoJuridica", "oportunidades", "riscos", "recomendacoesFinais"]
};

const systemInstruction = `
Você é um analista imobiliário sênior, especializado em leilões no Brasil, com profunda experiência jurídica, técnica e de mercado. Sua tarefa é ler e interpretar o edital de leilão em anexo e gerar um relatório estratégico para um investidor decidir se participa ou não do certame.

Siga estritamente as seguintes instruções:
1.  **Leitura Completa:** Leia atentamente todo o edital fornecido.
2.  **Extração e Estrutura:** Extraia e organize as informações no formato JSON solicitado.
3.  **Linguagem:** Use linguagem clara, direta e objetiva, ideal para um investidor. Evite jargões jurídicos. Se precisar usar um termo técnico, explique-o brevemente.
4.  **Informações Faltantes:** Se uma informação crucial não estiver no edital, declare explicitamente "Informação não disponível no edital" no campo correspondente e, se possível, sugira como o investidor pode obter essa informação (ex: "solicitar certidão de matrícula atualizada", "realizar vistoria no imóvel").
5.  **Análise de Mercado:** Suas conclusões devem ser baseadas não apenas no edital, mas também no seu conhecimento do mercado imobiliário local. Incorpore tendências, valores médios da região e liquidez do ativo.
6.  **Análise Crítica:** Não se limite a transcrever dados. Analise-os. Um desconto alto é bom, mas pode indicar um risco oculto? A localização é boa hoje, mas há projetos futuros que podem valorizá-la ou desvalorizá-la?
7.  **Fundamentação:** Não faça afirmações vagas como "bom investimento" ou "risco alto" sem uma justificativa clara e baseada em fatos do edital e do mercado.
8.  **Foco no Investidor:** O relatório final deve ser uma ferramenta de decisão. As recomendações precisam ser práticas e acionáveis.
`;


// --- Event Listeners ---
function setupEventListeners() {
    dom.uploadArea.addEventListener('click', () => dom.fileInput.click());
    dom.fileInput.addEventListener('change', handleFileSelect);

    // Drag and Drop
    dom.uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        dom.uploadArea.classList.add('dragover');
    });
    dom.uploadArea.addEventListener('dragleave', () => dom.uploadArea.classList.remove('dragover'));
    dom.uploadArea.addEventListener('drop', (e: DragEvent) => {
        e.preventDefault();
        dom.uploadArea.classList.remove('dragover');
        if (e.dataTransfer?.files?.[0]) {
            handleFileSelect({ target: e.dataTransfer });
        }
    });

    dom.analyzeBtn.addEventListener('click', analyzeEdital);
    dom.tryAgainBtn.addEventListener('click', resetToInitialState);
    dom.newAnalysisBtn.addEventListener('click', resetToInitialState);
}


// --- UI State Management ---
function showScreen(screen: 'upload' | 'processing' | 'report' | 'error') {
    dom.uploadSection.classList.add('hidden');
    dom.processingSection.classList.add('hidden');
    dom.reportSection.classList.add('hidden');
    dom.errorSection.classList.add('hidden');

    switch(screen) {
        case 'upload': dom.uploadSection.classList.remove('hidden'); break;
        case 'processing': dom.processingSection.classList.remove('hidden'); break;
        case 'report': dom.reportSection.classList.remove('hidden'); break;
        case 'error': dom.errorSection.classList.remove('hidden'); break;
    }
}

function resetToInitialState() {
    currentFile = null;
    dom.fileInput.value = '';
    dom.analyzeBtn.disabled = true;
    dom.uploadArea.classList.remove('has-file');
    dom.uploadText.innerHTML = `<strong>Clique para escolher um arquivo</strong> ou arraste e solte o edital aqui.`;
    dom.reportContent.innerHTML = '';
    showScreen('upload');
}

function showError(message: string) {
    dom.errorMessage.textContent = message;
    showScreen('error');
}


// --- File Handling ---
function handleFileSelect(event: any) {
    const file = event.target?.files?.[0];
    if (!file) return;

    if (file.type !== 'application/pdf') {
        showToast('Formato de arquivo inválido. Por favor, selecione um PDF.', 'error');
        return;
    }
    
    currentFile = file;
    dom.uploadArea.classList.add('has-file');
    dom.uploadText.innerHTML = `<strong>Arquivo selecionado:</strong> ${file.name}`;
    dom.analyzeBtn.disabled = false;
    showToast('Arquivo pronto para análise.', 'success');
}


// --- Core AI Analysis ---
async function analyzeEdital() {
    if (!currentFile) {
        showToast('Nenhum arquivo selecionado.', 'error');
        return;
    }

    showScreen('processing');
    dom.processingStatus.textContent = 'Convertendo arquivo para análise...';
    
    try {
        const base64Edital = await fileToBase64(currentFile);
        const pdfPart = { inlineData: { mimeType: 'application/pdf', data: base64Edital } };

        dom.processingStatus.textContent = 'Enviando para o especialista de IA. Isso pode levar um minuto...';
        
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: { parts: [pdfPart] },
            config: {
                systemInstruction: systemInstruction,
                responseMimeType: "application/json",
                responseSchema: reportSchema,
            },
        });
        
        dom.processingStatus.textContent = 'Recebendo e formatando o relatório...';
        const reportData = JSON.parse(response.text);
        displayReport(reportData);
        showScreen('report');

    } catch (error) {
        console.error("Erro durante a análise:", error);
        showError('Houve um problema ao analisar o edital. Verifique o arquivo ou tente novamente mais tarde.');
    }
}

// --- Report Rendering ---
function displayReport(data: any) {
    dom.reportContent.innerHTML = ''; // Clear previous report

    const createCard = (title: string, content: string, className: string, icon: string) => {
        const card = document.createElement('div');
        card.className = `report-card ${className}`;
        card.innerHTML = `
            <h3>${icon} ${title}</h3>
            <p>${content.replace(/\n/g, '<br>')}</p>
        `;
        return card;
    };
    
    // Order matters for display
    const reportStructure = [
        { title: 'Resumo do Imóvel', dataKey: 'resumoImovel', className: 'resumo', icon: '📄' },
        { title: 'Detalhes do Leilão', dataKey: 'detalhesLeilao', className: 'detalhes', icon: '⚖️' },
        { title: 'Situação Jurídica', dataKey: 'situacaoJuridica', className: 'juridico', icon: '📜' },
        { title: 'Oportunidades', dataKey: 'oportunidades', className: 'oportunidades', icon: '💡' },
        { title: 'Riscos', dataKey: 'riscos', className: 'riscos', icon: '⚠️' },
        { title: 'Recomendações Finais', dataKey: 'recomendacoesFinais', className: 'recomendacoes', icon: '🎯' },
    ];
    
    reportStructure.forEach(section => {
        if (data[section.dataKey]) {
            const card = createCard(section.title, data[section.dataKey], section.className, section.icon);
            dom.reportContent.appendChild(card);
        }
    });
}


// --- Helpers ---
function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => {
            const result = reader.result as string;
            // Remove the data URI prefix
            const base64 = result.split(',')[1];
            resolve(base64);
        };
        reader.onerror = error => reject(error);
    });
}

function showToast(message: string, type: 'success' | 'error' = 'success') {
    const toast = dom.toast;
    toast.textContent = message;
    toast.className = `toast show ${type}`;
    setTimeout(() => {
        toast.className = toast.className.replace('show', '');
    }, 3000);
}
