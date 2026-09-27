-- CreateTable
-- Como o sintoma aparece para o paciente. Apresentação apenas — nunca entra na
-- classificação (regra 1 do ADR-001: limiar e algoritmo são dado versionado à parte).
CREATE TABLE `apresentacao_dos_sintomas` (
    `sintoma` ENUM('FEBRE', 'DIARREIA', 'NAUSEA_VOMITO', 'DOR', 'FALTA_DE_AR') NOT NULL,
    `emoji` VARCHAR(32) NULL,
    `atualizadoEm` DATETIME(3) NOT NULL,
    `atualizadoPorId` VARCHAR(191) NULL,

    PRIMARY KEY (`sintoma`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Semeia os emojis padrão para os cinco sintomas do MVP, para que a pergunta de porta
-- já nasça com apresentação em vez de ficar em branco até o admin configurar.
INSERT INTO `apresentacao_dos_sintomas` (`sintoma`, `emoji`, `atualizadoEm`, `atualizadoPorId`) VALUES
    ('FEBRE', '🤒', CURRENT_TIMESTAMP(3), NULL),
    ('DIARREIA', '🚽', CURRENT_TIMESTAMP(3), NULL),
    ('NAUSEA_VOMITO', '🤢', CURRENT_TIMESTAMP(3), NULL),
    ('DOR', '🤕', CURRENT_TIMESTAMP(3), NULL),
    ('FALTA_DE_AR', '😮‍💨', CURRENT_TIMESTAMP(3), NULL);
