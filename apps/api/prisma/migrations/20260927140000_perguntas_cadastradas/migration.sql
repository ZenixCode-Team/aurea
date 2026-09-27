-- CreateTable
-- Pergunta que o admin acrescentou a um sintoma (ADR-006). Só acrescenta: nunca
-- substitui pergunta base e nunca muda o sentido de resposta já dada.
CREATE TABLE `perguntas_cadastradas` (
    `id` VARCHAR(191) NOT NULL,
    `campo` VARCHAR(64) NOT NULL,
    `sintoma` ENUM('FEBRE', 'DIARREIA', 'NAUSEA_VOMITO', 'DOR', 'FALTA_DE_AR') NOT NULL,
    `pergunta` VARCHAR(200) NOT NULL,
    `tipo` ENUM('BOOLEANO', 'NUMERICO', 'INTEIRO', 'OPCAO') NOT NULL,
    `ajuda` VARCHAR(240) NULL,
    `unidade` VARCHAR(16) NULL,
    `minimo` DECIMAL(8, 2) NULL,
    `maximo` DECIMAL(8, 2) NULL,
    `casasDecimais` INTEGER NULL,
    `opcoes` JSON NULL,
    `dependeDeCampo` VARCHAR(64) NULL,
    `dependeDeValor` BOOLEAN NULL,
    `ordem` INTEGER NOT NULL,
    `ativa` BOOLEAN NOT NULL DEFAULT true,
    `criadaEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `criadaPorId` VARCHAR(191) NOT NULL,
    `atualizadaEm` DATETIME(3) NOT NULL,

    UNIQUE INDEX `perguntas_cadastradas_campo_key`(`campo`),
    INDEX `perguntas_cadastradas_sintoma_ativa_ordem_idx`(`sintoma`, `ativa`, `ordem`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
