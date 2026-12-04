import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';
import { LdapService, normalizeDepartmentName } from '../ldap/ldap.service';
import { CreateAssociateDto } from './dto/create-associate.dto';
import { UpdateAssociateDto } from './dto/update-associate.dto';

@Injectable()
export class AssociatesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ldapService: LdapService,
  ) {}

  async onModuleInit() {
    this.normalizeAllExistingAddresses().catch((err) =>
      console.error('Erro ao normalizar setores existentes:', err),
    );
  }

  private async normalizeAllExistingAddresses() {
    const associates = await this.prisma.associate.findMany({
      select: { id: true, address: true },
    });

    for (const assoc of associates) {
      if (assoc.address) {
        const norm = normalizeDepartmentName(assoc.address);
        const newAddress = `Departamento: ${norm}`;
        if (assoc.address !== newAddress) {
          await this.prisma.associate.update({
            where: { id: assoc.id },
            data: { address: newAddress },
          });
        }
      }
    }
  }

  private cleanCpf(cpf: string): string {
    return cpf.replace(/\D/g, '');
  }

  private normalizeObservations(observations?: string | null): string | null {
    if (!observations) return null;
    const trimmed = observations.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  async create(createDto: CreateAssociateDto) {
    const cleanedCpf = createDto.cpf && createDto.cpf.trim() ? this.cleanCpf(createDto.cpf) : null;
    const emailClean = createDto.email && createDto.email.trim() ? createDto.email.toLowerCase().trim() : null;
    const cardNumber = createDto.cardNumber?.trim() || null;
    const observations = this.normalizeObservations(createDto.observations);
    const giftReceived = createDto.giftReceived ?? false;
    const maternityLeave = createDto.maternityLeave ?? false;
    const inssLeave = createDto.inssLeave ?? false;

    let cardRetrievedAt: Date | null = null;
    if (createDto.cardRetrieved) {
      cardRetrievedAt = createDto.cardRetrievedAt ? new Date(createDto.cardRetrievedAt) : new Date();
    }

    const birthDate = createDto.birthDate ? new Date(createDto.birthDate) : null;
    const admissionDate = createDto.admissionDate ? new Date(createDto.admissionDate) : null;
    const associationDate = createDto.associationDate ? new Date(createDto.associationDate) : null;
    const address = createDto.address
      ? createDto.address.startsWith('Departamento: ')
        ? createDto.address
        : `Departamento: ${normalizeDepartmentName(createDto.address)}`
      : null;

    // Check CPF duplicate if provided
    if (cleanedCpf) {
      const existingCpf = await this.prisma.associate.findFirst({
        where: { cpf: cleanedCpf },
      });
      if (existingCpf) {
        if (existingCpf.deletedAt) {
          return this.prisma.associate.update({
            where: { id: existingCpf.id },
            data: {
              name: createDto.name,
              email: emailClean,
              phone: createDto.phone || null,
              birthDate,
              address,
              admissionDate,
              associationDate,
              cardNumber,
              cardRetrieved: createDto.cardRetrieved ?? false,
              cardRetrievedAt,
              observations,
              giftReceived,
              maternityLeave,
              inssLeave,
              active: createDto.active ?? true,
              deletedAt: null,
            },
          });
        }
        throw new BadRequestException(`Já existe um associado cadastrado com o CPF "${createDto.cpf}".`);
      }
    }

    // Check Email duplicate if provided
    if (emailClean) {
      const existingEmail = await this.prisma.associate.findFirst({
        where: { email: emailClean },
      });
      if (existingEmail) {
        if (existingEmail.deletedAt) {
          return this.prisma.associate.update({
            where: { id: existingEmail.id },
            data: {
              name: createDto.name,
              cpf: cleanedCpf,
              phone: createDto.phone || null,
              birthDate,
              address,
              admissionDate,
              associationDate,
              cardNumber,
              cardRetrieved: createDto.cardRetrieved ?? false,
              cardRetrievedAt,
              observations,
              giftReceived,
              maternityLeave,
              inssLeave,
              active: createDto.active ?? true,
              deletedAt: null,
            },
          });
        }
        throw new BadRequestException(`Já existe um associado cadastrado com o e-mail "${createDto.email}".`);
      }
    }

    if (cardNumber) {
      const existingCard = await this.prisma.associate.findFirst({
        where: { cardNumber },
      });
      if (existingCard && !existingCard.deletedAt) {
        throw new BadRequestException('Já existe um associado cadastrado com este número de carteirinha.');
      }
    }

    return this.prisma.associate.create({
      data: {
        name: createDto.name,
        cpf: cleanedCpf,
        email: emailClean,
        phone: createDto.phone || null,
        birthDate,
        address,
        admissionDate,
        associationDate,
        cardNumber,
        cardRetrieved: createDto.cardRetrieved ?? false,
        cardRetrievedAt,
        observations,
        giftReceived,
        maternityLeave,
        inssLeave,
        active: createDto.active ?? true,
      },
    });
  }

  async findAll(
    search?: string,
    active?: boolean,
    cardRetrieved?: boolean,
    giftReceived?: boolean,
    maternityLeave?: boolean,
    inssLeave?: boolean,
    department?: string,
    birthDate?: string,
    admissionDate?: string,
    letter?: string,
    page: number = 1,
    limit: number = 10,
  ) {
    const where: any = {
      deletedAt: null,
    };

    if (search && search.trim()) {
      const searchTerm = search.trim();
      const cleanSearch = this.cleanCpf(searchTerm);

      if (searchTerm.length === 1) {
        where.OR = [
          { name: { startsWith: searchTerm, mode: 'insensitive' } },
          { name: { contains: ` ${searchTerm}`, mode: 'insensitive' } },
          { email: { startsWith: searchTerm, mode: 'insensitive' } },
          { cardNumber: { startsWith: searchTerm, mode: 'insensitive' } },
          { cpf: { startsWith: cleanSearch || searchTerm } },
        ];
      } else {
        const orConditions: any[] = [
          { name: { startsWith: searchTerm, mode: 'insensitive' } },
          { name: { contains: ` ${searchTerm}`, mode: 'insensitive' } },
          { name: { contains: searchTerm, mode: 'insensitive' } },
          { email: { contains: searchTerm, mode: 'insensitive' } },
          { cardNumber: { contains: searchTerm, mode: 'insensitive' } },
          { observations: { contains: searchTerm, mode: 'insensitive' } },
        ];

        if (cleanSearch) {
          orConditions.push({ cpf: { contains: cleanSearch } });
        } else {
          orConditions.push({ cpf: { contains: searchTerm } });
        }

        where.OR = orConditions;
      }
    }

    if (letter && letter.trim() && letter !== 'all') {
      where.name = { startsWith: letter.trim(), mode: 'insensitive' };
    }

    if (typeof active === 'boolean') {
      where.active = active;
    }

    if (typeof cardRetrieved === 'boolean') {
      where.cardRetrieved = cardRetrieved;
    }

    if (typeof giftReceived === 'boolean') {
      where.giftReceived = giftReceived;
    }

    if (typeof maternityLeave === 'boolean') {
      where.maternityLeave = maternityLeave;
    }

    if (typeof inssLeave === 'boolean') {
      where.inssLeave = inssLeave;
    }

    if (department && department.trim() && department !== 'all') {
      const targetNorm = normalizeDepartmentName(department);
      where.address = { contains: targetNorm, mode: 'insensitive' };
    }

    if (birthDate && birthDate.trim()) {
      const dateParts = birthDate.trim().split('-');
      if (dateParts.length === 3) {
        const year = parseInt(dateParts[0], 10);
        const month = parseInt(dateParts[1], 10) - 1;
        const day = parseInt(dateParts[2], 10);
        const start = new Date(Date.UTC(year, month, day - 1, 12, 0, 0, 0));
        const end = new Date(Date.UTC(year, month, day + 1, 12, 0, 0, 999));
        where.birthDate = { gte: start, lte: end };
      }
    }

    if (admissionDate && admissionDate.trim()) {
      const dateParts = admissionDate.trim().split('-');
      if (dateParts.length === 3) {
        const year = parseInt(dateParts[0], 10);
        const month = parseInt(dateParts[1], 10) - 1;
        const day = parseInt(dateParts[2], 10);
        const start = new Date(Date.UTC(year, month, day - 1, 12, 0, 0, 0));
        const end = new Date(Date.UTC(year, month, day + 1, 12, 0, 0, 999));
        where.admissionDate = { gte: start, lte: end };
      }
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Math.min(100000, Number(limit) || 10));
    const skip = (pageNum - 1) * limitNum;

    const [total, data] = await Promise.all([
      this.prisma.associate.count({ where }),
      this.prisma.associate.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: { name: 'asc' },
      }),
    ]);

    const totalPages = total > 0 ? Math.ceil(total / limitNum) : 1;

    return {
      data,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages,
    };
  }

  private maskCpf(cpf?: string | null): string {
    if (!cpf) return 'Não informado';
    const digits = cpf.replace(/\D/g, '');
    if (digits.length !== 11) return '***.***.***-**';
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }

  async findAllForPartner(
    search?: string,
    active?: boolean,
    page: number = 1,
    limit: number = 15,
    partnerBenefitId?: string,
  ) {
    const where: any = {
      deletedAt: null,
    };

    if (search && search.trim()) {
      const searchTerm = search.trim();
      const cleanSearch = this.cleanCpf(searchTerm);

      const orConditions: any[] = [
        { name: { startsWith: searchTerm, mode: 'insensitive' } },
        { name: { contains: searchTerm, mode: 'insensitive' } },
        { cardNumber: { contains: searchTerm, mode: 'insensitive' } },
      ];

      if (cleanSearch) {
        orConditions.push({ cpf: { contains: cleanSearch } });
      } else {
        orConditions.push({ cpf: { contains: searchTerm } });
      }

      where.OR = orConditions;
    }

    if (typeof active === 'boolean') {
      where.active = active;
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Math.min(100, Number(limit) || 15));
    const skip = (pageNum - 1) * limitNum;

    const [total, rawAssociates] = await Promise.all([
      this.prisma.associate.count({ where }),
      this.prisma.associate.findMany({
        where,
        skip,
        take: limitNum,
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          cpf: true,
          cardNumber: true,
          active: true,
          associationDate: true,
        },
      }),
    ]);

    const usageMap = new Map<string, { lastUsedAt: Date; usageCount: number }>();

    if (partnerBenefitId && rawAssociates.length > 0) {
      const stats = await this.prisma.$queryRaw<
        Array<{ associate_id: string; last_used_at: Date; usage_count: number }>
      >`
        SELECT
          associate_id,
          MAX(created_at) AS last_used_at,
          COUNT(*)::int AS usage_count
        FROM discount_usages
        WHERE partner_benefit_id = ${partnerBenefitId}
        GROUP BY associate_id
      `;

      for (const s of stats) {
        usageMap.set(s.associate_id, {
          lastUsedAt: s.last_used_at,
          usageCount: Number(s.usage_count),
        });
      }
    }

    const data = rawAssociates.map((a) => {
      const u = usageMap.get(a.id);
      return {
        id: a.id,
        name: a.name,
        maskedCpf: this.maskCpf(a.cpf),
        cardNumber: a.cardNumber,
        active: a.active,
        associationDate: a.associationDate,
        lastUsedAt: u?.lastUsedAt || null,
        usageCount: u?.usageCount || 0,
      };
    });

    const totalPages = total > 0 ? Math.ceil(total / limitNum) : 1;

    return {
      data,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages,
    };
  }

  async getDepartments(): Promise<string[]> {
    const associates = await this.prisma.associate.findMany({
      where: { deletedAt: null },
      select: { address: true },
      distinct: ['address'],
    });

    const depts = new Set<string>();
    for (const a of associates) {
      if (a.address) {
        if (a.address.startsWith('Departamento: ')) {
          depts.add(a.address.replace('Departamento: ', '').trim());
        } else {
          depts.add(a.address.trim());
        }
      }
    }
    return Array.from(depts).sort();
  }

  async findOne(id: string) {
    const associate = await this.prisma.associate.findFirst({
      where: { id, deletedAt: null },
    });

    if (!associate) {
      throw new NotFoundException(`Associado com ID "${id}" não foi encontrado.`);
    }

    return associate;
  }

  async update(id: string, updateDto: UpdateAssociateDto) {
    await this.findOne(id);

    const data: any = { ...updateDto };

    if (updateDto.cpf !== undefined) {
      data.cpf = updateDto.cpf && updateDto.cpf.trim() ? this.cleanCpf(updateDto.cpf) : null;
      if (data.cpf) {
        const existingCpf = await this.prisma.associate.findFirst({
          where: { cpf: data.cpf, id: { not: id } },
        });
        if (existingCpf) {
          throw new BadRequestException('Outro associado já utiliza este CPF.');
        }
      }
    }

    if (updateDto.email !== undefined) {
      data.email = updateDto.email && updateDto.email.trim() ? updateDto.email.toLowerCase().trim() : null;
      if (data.email) {
        const existingEmail = await this.prisma.associate.findFirst({
          where: { email: data.email, id: { not: id } },
        });
        if (existingEmail) {
          throw new BadRequestException('Outro associado já utiliza este e-mail.');
        }
      }
    }

    if (updateDto.birthDate !== undefined) {
      data.birthDate = updateDto.birthDate ? new Date(updateDto.birthDate) : null;
    }
    if (updateDto.admissionDate !== undefined) {
      data.admissionDate = updateDto.admissionDate ? new Date(updateDto.admissionDate) : null;
    }
    if (updateDto.associationDate !== undefined) {
      data.associationDate = updateDto.associationDate ? new Date(updateDto.associationDate) : null;
    }
    if (updateDto.address !== undefined) {
      data.address = updateDto.address
        ? updateDto.address.startsWith('Departamento: ')
          ? updateDto.address
          : `Departamento: ${normalizeDepartmentName(updateDto.address)}`
        : null;
    }

    if (updateDto.cardNumber !== undefined) {
      data.cardNumber = updateDto.cardNumber?.trim() || null;
      if (data.cardNumber) {
        const existingCard = await this.prisma.associate.findFirst({
          where: { cardNumber: data.cardNumber, id: { not: id } },
        });
        if (existingCard) {
          throw new BadRequestException('Outro associado já utiliza este número de carteirinha.');
        }
      }
    }

    if (updateDto.birthDate) data.birthDate = new Date(updateDto.birthDate);
    if (updateDto.admissionDate) data.admissionDate = new Date(updateDto.admissionDate);
    if (updateDto.associationDate) data.associationDate = new Date(updateDto.associationDate);

    if (updateDto.cardRetrieved !== undefined) {
      if (updateDto.cardRetrieved) {
        data.cardRetrievedAt = updateDto.cardRetrievedAt ? new Date(updateDto.cardRetrievedAt) : new Date();
      } else {
        data.cardRetrievedAt = null;
      }
    }

    if (updateDto.observations !== undefined) {
      data.observations = this.normalizeObservations(updateDto.observations);
    }

    if (updateDto.giftReceived !== undefined) {
      data.giftReceived = Boolean(updateDto.giftReceived);
    }

    if (updateDto.maternityLeave !== undefined) {
      data.maternityLeave = Boolean(updateDto.maternityLeave);
    }

    if (updateDto.inssLeave !== undefined) {
      data.inssLeave = Boolean(updateDto.inssLeave);
    }

    return this.prisma.associate.update({
      where: { id },
      data,
    });
  }

  async toggleCardRetrieved(id: string, cardRetrieved?: boolean) {
    const associate = await this.findOne(id);
    const nextState = cardRetrieved !== undefined ? cardRetrieved : !associate.cardRetrieved;

    return this.prisma.associate.update({
      where: { id },
      data: {
        cardRetrieved: nextState,
        cardRetrievedAt: nextState ? new Date() : null,
      },
    });
  }

  async toggleGiftReceived(id: string, giftReceived?: boolean) {
    const associate = await this.findOne(id);
    const nextState = giftReceived !== undefined ? giftReceived : !associate.giftReceived;

    return this.prisma.associate.update({
      where: { id },
      data: {
        giftReceived: nextState,
      },
    });
  }

  async remove(id: string) {
    await this.findOne(id);

    return this.prisma.associate.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        active: false,
      },
    });
  }

  async importAllFromLdap() {
    const ldapUsers = await this.ldapService.fetchAllLdapUsers();
    const existingAssociates = await this.prisma.associate.findMany();

    const cpfMap = new Map<string, any>();
    const emailMap = new Map<string, any>();

    for (const assoc of existingAssociates) {
      if (assoc.cpf) {
        cpfMap.set(assoc.cpf, assoc);
      }
      if (assoc.email) {
        emailMap.set(assoc.email.toLowerCase().trim(), assoc);
      }
    }

    let imported = 0;
    let skipped = 0;
    let reactivated = 0;
    const errors: string[] = [];

    const today = new Date();
    const defaultBirthDate = new Date('1990-01-01');

    for (const user of ldapUsers) {
      if (!user.cpf) {
        continue;
      }

      const cleanCpf = this.cleanCpf(user.cpf);
      if (cleanCpf.length !== 11) {
        continue; // Ignora contas sem CPF ou contas de sistema/impressoras
      }

      let email = user.email?.toLowerCase().trim();
      if (!email) {
        email = `${user.username.toLowerCase().trim()}@hsjeronimo.com.br`;
      }

      const existing = cpfMap.get(cleanCpf) || emailMap.get(email);

      const address = user.departamento
        ? `Departamento: ${user.departamento}`
        : 'Hospital Regional São Jerônimo';

      if (existing) {
        if (existing.deletedAt) {
          try {
            await this.prisma.associate.update({
              where: { id: existing.id },
              data: {
                name: user.nome_completo || existing.name,
                phone: user.telefone || existing.phone,
                address,
                active: true,
                deletedAt: null,
              },
            });
            reactivated++;
            existing.deletedAt = null;
            existing.active = true;
          } catch (err: any) {
            errors.push(`Erro ao reativar ${user.nome_completo} (${cleanCpf}): ${err.message}`);
          }
        } else {
          skipped++;
        }
      } else {
        let finalEmail = email;
        if (emailMap.has(finalEmail) && !cpfMap.has(cleanCpf)) {
          finalEmail = `${user.username.toLowerCase().trim()}.${cleanCpf.slice(-4)}@hsjeronimo.com.br`;
        }

        try {
          const created = await this.prisma.associate.create({
            data: {
              name: user.nome_completo,
              cpf: cleanCpf,
              email: finalEmail,
              phone: user.telefone || null,
              address,
              birthDate: defaultBirthDate,
              admissionDate: today,
              associationDate: today,
              active: true,
              cardRetrieved: false,
              giftReceived: false,
              maternityLeave: false,
              inssLeave: false,
            },
          });
          imported++;
          cpfMap.set(cleanCpf, created);
          emailMap.set(finalEmail, created);
        } catch (err: any) {
          errors.push(`Erro ao importar ${user.nome_completo} (${cleanCpf}): ${err.message}`);
        }
      }
    }

    return {
      totalLdap: ldapUsers.length,
      imported,
      skipped,
      reactivated,
      errors,
    };
  }

  async generateAssociatesPdf(options: {
    search?: string;
    active?: boolean;
    partnerName?: string;
  }): Promise<Buffer> {
    const where: any = {
      deletedAt: null,
    };

    if (options.search && options.search.trim()) {
      const searchTerm = options.search.trim();
      const cleanSearch = this.cleanCpf(searchTerm);

      const orConditions: any[] = [
        { name: { startsWith: searchTerm, mode: 'insensitive' } },
        { name: { contains: searchTerm, mode: 'insensitive' } },
        { cardNumber: { contains: searchTerm, mode: 'insensitive' } },
      ];

      if (cleanSearch) {
        orConditions.push({ cpf: { contains: cleanSearch } });
      } else {
        orConditions.push({ cpf: { contains: searchTerm } });
      }

      where.OR = orConditions;
    }

    if (typeof options.active === 'boolean') {
      where.active = options.active;
    }

    const associates = await this.prisma.associate.findMany({
      where,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        cpf: true,
        cardNumber: true,
        active: true,
      },
    });

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        margin: 36,
        size: 'A4',
        bufferPages: true,
      });

      const buffers: Buffer[] = [];
      doc.on('data', (chunk) => buffers.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      const pageWidth = doc.page.width;
      const leftMargin = 36;
      const contentWidth = pageWidth - leftMargin * 2;

      const colSeqWidth = 28;
      const colNameWidth = 240;
      const colCpfWidth = 100;
      const colCardWidth = 85;
      const colStatusWidth = 70;
      const rowHeight = 16;
      const maxY = doc.page.height - 45;

      const drawHeader = (isFirstPage: boolean) => {
        if (isFirstPage) {
          doc
            .font('Helvetica-Bold')
            .fontSize(13)
            .fillColor('#0f172a')
            .text('ASSOCIAÇÃO DOS FUNCIONÁRIOS DO HRSJ', leftMargin, 36, { align: 'center' });

          doc
            .font('Helvetica')
            .fontSize(9)
            .fillColor('#475569')
            .text('Relação Oficial de Associados Elegíveis para Convênios e Benefícios', { align: 'center' });

          doc.moveDown(0.3);

          const nowStr = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
          let metaText = `Emissão: ${nowStr} • Total Listado: ${associates.length} associados`;
          if (options.partnerName) {
            metaText += ` • Estabelecimento: ${options.partnerName}`;
          }
          doc
            .font('Helvetica')
            .fontSize(7.5)
            .fillColor('#64748b')
            .text(metaText, { align: 'center' });

          doc.moveDown(0.5);

          // LGPD Notice Box
          const boxY = doc.y;
          const boxHeight = 32;
          doc
            .rect(leftMargin, boxY, contentWidth, boxHeight)
            .fillAndStroke('#eff6ff', '#bfdbfe');

          doc
            .font('Helvetica-Bold')
            .fontSize(7.2)
            .fillColor('#1e40af')
            .text('TERMO DE CONFORMIDADE LGPD (Lei nº 13.709/2018):', leftMargin + 8, boxY + 5, {
              continued: true,
            })
            .font('Helvetica')
            .fillColor('#1e3a8a')
            .text(
              ' Documento confidencial de uso exclusivo para conferência de associados em estabelecimentos conveniados. Proibido repasse ou divulgação externa. CPFs parcialmente mascarados para proteção dos titulares.',
              { lineGap: 1 }
            );

          doc.y = boxY + boxHeight + 8;
        } else {
          doc
            .font('Helvetica-Bold')
            .fontSize(8)
            .fillColor('#475569')
            .text('ASSOCIAÇÃO DOS FUNCIONÁRIOS DO HRSJ • Relação de Associados (Continuação)', leftMargin, 32);

          doc.y = 46;
        }

        // Table Header
        const tableHeaderY = doc.y;
        doc
          .rect(leftMargin, tableHeaderY, contentWidth, 18)
          .fill('#1e293b');

        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor('#ffffff');

        doc.text('#', leftMargin + 5, tableHeaderY + 5, { width: colSeqWidth, lineBreak: false });
        doc.text('Nome do Associado', leftMargin + colSeqWidth + 5, tableHeaderY + 5, { width: colNameWidth, lineBreak: false });
        doc.text('CPF', leftMargin + colSeqWidth + colNameWidth + 3, tableHeaderY + 5, { width: colCpfWidth, lineBreak: false });
        doc.text('Carteirinha', leftMargin + colSeqWidth + colNameWidth + colCpfWidth + 3, tableHeaderY + 5, { width: colCardWidth, lineBreak: false });
        doc.text('Situação', leftMargin + colSeqWidth + colNameWidth + colCpfWidth + colCardWidth + 3, tableHeaderY + 5, { width: colStatusWidth, lineBreak: false });

        doc.y = tableHeaderY + 18;
      };

      // Start drawing
      drawHeader(true);

      associates.forEach((assoc, index) => {
        if (doc.y + rowHeight > maxY) {
          doc.addPage();
          drawHeader(false);
        }

        const currentY = doc.y;
        const isEven = index % 2 === 0;

        if (isEven) {
          doc
            .rect(leftMargin, currentY, contentWidth, rowHeight)
            .fill('#f8fafc');
        }

        doc
          .strokeColor('#f1f5f9')
          .lineWidth(0.5)
          .moveTo(leftMargin, currentY + rowHeight)
          .lineTo(leftMargin + contentWidth, currentY + rowHeight)
          .stroke();

        doc.font('Helvetica').fontSize(7.2).fillColor('#64748b');
        doc.text(String(index + 1), leftMargin + 5, currentY + 4, { width: colSeqWidth, lineBreak: false });

        doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#1e293b');
        doc.text(assoc.name || 'Sem nome', leftMargin + colSeqWidth + 5, currentY + 4, {
          width: colNameWidth - 10,
          lineBreak: false,
          ellipsis: true,
        });

        doc.font('Helvetica').fontSize(7.2).fillColor('#334155');
        const masked = this.maskCpf(assoc.cpf);
        doc.text(masked, leftMargin + colSeqWidth + colNameWidth + 3, currentY + 4, { width: colCpfWidth, lineBreak: false });

        const card = assoc.cardNumber ? assoc.cardNumber.trim() : '-';
        doc.text(card, leftMargin + colSeqWidth + colNameWidth + colCpfWidth + 3, currentY + 4, { width: colCardWidth, lineBreak: false });

        const isActive = assoc.active;
        if (isActive) {
          doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#15803d');
          doc.text('ATIVO', leftMargin + colSeqWidth + colNameWidth + colCpfWidth + colCardWidth + 3, currentY + 4, { lineBreak: false });
        } else {
          doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#b91c1c');
          doc.text('INATIVO', leftMargin + colSeqWidth + colNameWidth + colCpfWidth + colCardWidth + 3, currentY + 4, { lineBreak: false });
        }

        doc.y = currentY + rowHeight;
      });

      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        const oldBottomMargin = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc
          .font('Helvetica')
          .fontSize(6.8)
          .fillColor('#94a3b8')
          .text(
            `Página ${i + 1} de ${range.count} • Associação dos Funcionários do HRSJ • Uso Restrito para Convênios (LGPD)`,
            leftMargin,
            doc.page.height - 25,
            { align: 'center', width: contentWidth, lineBreak: false }
          );
        doc.page.margins.bottom = oldBottomMargin;
      }

      doc.end();
    });
  }

  async verifyAdminAuthorization(authHeader?: string): Promise<boolean> {
    if (!authHeader) return false;

    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const match = token.match(/^token-hrsj-([0-9a-fA-F-]{36})-\d+$/);
    if (!match) return false;

    const userId = match[1];
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, active: true },
    });

    return Boolean(user && user.active && user.role === 'ADMIN');
  }

  private resolveHospitalLogoPath(): string | null {
    const candidates = [
      path.join(__dirname, '..', 'assets', 'logo-hrsj.jpg'),
      path.join(process.cwd(), 'src', 'assets', 'logo-hrsj.jpg'),
      path.join(process.cwd(), 'dist', 'assets', 'logo-hrsj.jpg'),
    ];

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }

    return null;
  }

  private extractCleanDepartment(address?: string | null): string {
    if (!address || !address.trim()) return 'Não informado';
    if (address.startsWith('Departamento: ')) {
      return address.substring('Departamento: '.length).trim() || 'Não informado';
    }
    return address.trim();
  }

  private extractInitialLetter(name?: string | null): string {
    if (!name || !name.trim()) return 'Outros';
    const normalized = name
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    const firstChar = normalized.charAt(0);
    return /^[A-Z]$/.test(firstChar) ? firstChar : 'Outros';
  }

  private sanitizeWorksheetName(rawName: string, usedNames: Set<string>): string {
    // Excel forbids: \ / ? * [ ] : and leading/trailing single quotes, max 31 chars
    let cleaned = rawName
      .replace(/[\\/?*[\]:]/g, ' - ')
      .replace(/\s+/g, ' ')
      .replace(/^'+|'+$/g, '')
      .trim();

    if (!cleaned) {
      cleaned = 'Planilha';
    }

    let candidate = cleaned.slice(0, 31).trim().replace(/^'+|'+$/g, '') || 'Planilha';
    let counter = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      const suffix = ` (${counter})`;
      const base = cleaned.slice(0, Math.max(1, 31 - suffix.length)).trim();
      candidate = `${base}${suffix}`;
      counter++;
    }

    usedNames.add(candidate.toLowerCase());
    return candidate;
  }

  private createStyledHeaderBlock(params: {
    worksheet: ExcelJS.Worksheet;
    totalCols: number;
    lastColLetter: string;
    logoId: number | null;
    sheetTitle: string;
    sheetSubtitle: string;
    metaLeft: string;
    metaRight: string;
  }) {
    const {
      worksheet,
      totalCols,
      lastColLetter,
      logoId,
      sheetTitle,
      sheetSubtitle,
      metaLeft,
      metaRight,
    } = params;

    const COLOR_NAVY = 'FF1B4978';
    const COLOR_BLUE = 'FF2B74B9';
    const COLOR_SOFT_BLUE = 'FFEFF6FF';
    const COLOR_SOFT_BORDER = 'FFBFDBFE';
    const COLOR_TEXT_MUTED = 'FF475569';
    const COLOR_WHITE = 'FFFFFFFF';

    worksheet.getRow(1).height = 24;
    worksheet.getRow(2).height = 30;
    worksheet.getRow(3).height = 22;

    for (let r = 1; r <= 3; r++) {
      for (let c = 1; c <= totalCols; c++) {
        worksheet.getCell(r, c).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: COLOR_WHITE },
        };
      }
    }

    worksheet.mergeCells('A1:B3');

    if (logoId !== null) {
      worksheet.addImage(logoId, {
        tl: { col: 0.1, row: 0.14 },
        ext: { width: 206, height: 87 },
        editAs: 'oneCell',
      });
    } else {
      const fallbackCell = worksheet.getCell('A1');
      fallbackCell.value = 'HOSPITAL REGIONAL DE SÃO JERÔNIMO';
      fallbackCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COLOR_BLUE } };
      fallbackCell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    }

    worksheet.mergeCells(`C1:${lastColLetter}1`);
    const orgCell = worksheet.getCell('C1');
    orgCell.value = 'ASSOCIAÇÃO DOS FUNCIONÁRIOS • HRSJ';
    orgCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_BLUE } };
    orgCell.alignment = { horizontal: 'right', vertical: 'bottom' };

    worksheet.mergeCells(`C2:${lastColLetter}2`);
    const titleCell = worksheet.getCell('C2');
    titleCell.value = sheetTitle.toUpperCase();
    titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: COLOR_NAVY } };
    titleCell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };

    worksheet.mergeCells(`C3:${lastColLetter}3`);
    const subtitleCell = worksheet.getCell('C3');
    subtitleCell.value = sheetSubtitle;
    subtitleCell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: COLOR_TEXT_MUTED } };
    subtitleCell.alignment = { horizontal: 'right', vertical: 'top' };

    for (let c = 1; c <= totalCols; c++) {
      worksheet.getCell(3, c).border = {
        bottom: { style: 'medium', color: { argb: COLOR_BLUE } },
      };
    }

    // Row 4: Metadata & Control Bar
    worksheet.getRow(4).height = 23;
    worksheet.mergeCells('A4:B4');
    const metaLeftCell = worksheet.getCell('A4');
    metaLeftCell.value = metaLeft;
    metaLeftCell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: COLOR_NAVY } };
    metaLeftCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

    worksheet.mergeCells(`C4:${lastColLetter}4`);
    const metaRightCell = worksheet.getCell('C4');
    metaRightCell.value = metaRight;
    metaRightCell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: COLOR_NAVY } };
    metaRightCell.alignment = { horizontal: 'right', vertical: 'middle' };

    for (let c = 1; c <= totalCols; c++) {
      const cell = worksheet.getCell(4, c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: COLOR_SOFT_BLUE },
      };
      cell.border = {
        top: { style: 'thin', color: { argb: COLOR_SOFT_BORDER } },
        bottom: { style: 'thin', color: { argb: COLOR_SOFT_BORDER } },
        left: c === 1 ? { style: 'thin', color: { argb: COLOR_SOFT_BORDER } } : undefined,
        right: c === totalCols ? { style: 'thin', color: { argb: COLOR_SOFT_BORDER } } : undefined,
      };
    }

    // Row 5: Breathing spacer
    worksheet.getRow(5).height = 7;
  }

  private buildAssociateListWorksheet(params: {
    workbook: ExcelJS.Workbook;
    tabName: string;
    logoId: number | null;
    sheetTitle: string;
    sheetSubtitle: string;
    associates: Array<{ id: string; name: string; address: string | null; active: boolean }>;
    includeDepartment: boolean;
    extraBlankRows: number;
    metaLeft: string;
    footerLeft: string;
  }) {
    const {
      workbook,
      tabName,
      logoId,
      sheetTitle,
      sheetSubtitle,
      associates,
      includeDepartment,
      extraBlankRows,
      metaLeft,
      footerLeft,
    } = params;

    const COLOR_NAVY = 'FF1B4978';
    const COLOR_BLUE = 'FF2B74B9';
    const COLOR_SOFT_BLUE = 'FFEFF6FF';
    const COLOR_ZEBRA = 'FFF8FAFC';
    const COLOR_BORDER_LIGHT = 'FFCBD5E1';
    const COLOR_BORDER_ROW = 'FF94A3B8';
    const COLOR_TEXT_DARK = 'FF0F172A';
    const COLOR_TEXT_MUTED = 'FF475569';
    const COLOR_TEXT_SEQ = 'FF64748B';
    const COLOR_WHITE = 'FFFFFFFF';

    const worksheet = workbook.addWorksheet(tabName, {
      views: [{ state: 'frozen', ySplit: 6, showGridLines: true }],
      pageSetup: {
        paperSize: 9, // A4
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        horizontalCentered: true,
        margins: {
          left: 0.35,
          right: 0.35,
          top: 0.4,
          bottom: 0.55,
          header: 0.2,
          footer: 0.25,
        },
        printTitlesRow: '6:6',
      },
    });

    // Google Sheets & Excel safe footer: short left text, empty center (prevents overlap), and "&P" without "&N"
    const safeLeft = footerLeft.slice(0, 42).replace(/&/g, '&&');
    worksheet.headerFooter.oddFooter = `&L${safeLeft}&RPágina &P`;

    const totalCols = includeDepartment ? 6 : 5;
    const lastColLetter = includeDepartment ? 'F' : 'E';
    const dateColIndex = includeDepartment ? 4 : 3;
    const recipientNameColIndex = includeDepartment ? 5 : 4;

    if (includeDepartment) {
      worksheet.columns = [
        { key: 'seq', width: 5.5 },
        { key: 'name', width: 30 },
        { key: 'department', width: 18 },
        { key: 'date', width: 14 },
        { key: 'recipientName', width: 29 },
        { key: 'signature', width: 26 },
      ];
    } else {
      worksheet.columns = [
        { key: 'seq', width: 6 },
        { key: 'name', width: 34 },
        { key: 'date', width: 15 },
        { key: 'recipientName', width: 32 },
        { key: 'signature', width: 28 },
      ];
    }

    this.createStyledHeaderBlock({
      worksheet,
      totalCols,
      lastColLetter,
      logoId,
      sheetTitle,
      sheetSubtitle,
      metaLeft,
      metaRight: 'Responsável pela entrega: ____________________________________',
    });

    // Row 6: Table column headers
    const headerRow = worksheet.getRow(6);
    headerRow.height = 28;

    const headers = includeDepartment
      ? [
          'Nº',
          'NOME DO FUNCIONÁRIO',
          'SETOR / DEPARTAMENTO',
          'DATA DE RETIRADA',
          'NOME COMPLETO DE QUEM RETIROU',
          'ASSINATURA DE QUEM RETIROU',
        ]
      : [
          'Nº',
          'NOME DO FUNCIONÁRIO',
          'DATA DE RETIRADA',
          'NOME COMPLETO DE QUEM RETIROU',
          'ASSINATURA DE QUEM RETIROU',
        ];

    headers.forEach((text, idx) => {
      const colNumber = idx + 1;
      const cell = headerRow.getCell(colNumber);
      cell.value = text;
      cell.font = {
        name: 'Calibri',
        size: 9,
        bold: true,
        color: { argb: COLOR_WHITE },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: COLOR_NAVY },
      };
      cell.alignment = {
        horizontal: colNumber === 2 || (includeDepartment && colNumber === 3) ? 'left' : 'center',
        vertical: 'middle',
        indent: colNumber === 2 || (includeDepartment && colNumber === 3) ? 1 : 0,
        wrapText: true,
      };
      cell.border = {
        top: { style: 'medium', color: { argb: COLOR_NAVY } },
        bottom: { style: 'medium', color: { argb: COLOR_NAVY } },
        left: { style: 'thin', color: { argb: COLOR_BLUE } },
        right: { style: 'thin', color: { argb: COLOR_BLUE } },
      };
    });

    // Data rows (Row 7+)
    const dataStartRow = 7;
    const rowBorder: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: COLOR_BORDER_LIGHT } },
      bottom: { style: 'thin', color: { argb: COLOR_BORDER_ROW } },
      left: { style: 'thin', color: { argb: COLOR_BORDER_LIGHT } },
      right: { style: 'thin', color: { argb: COLOR_BORDER_LIGHT } },
    };

    associates.forEach((assoc, index) => {
      const rowNum = dataStartRow + index;
      const row = worksheet.getRow(rowNum);
      row.height = 25;

      const isZebra = index % 2 === 1;
      const rowValues = includeDepartment
        ? [index + 1, assoc.name || 'Sem nome', this.extractCleanDepartment(assoc.address), '', '', '']
        : [index + 1, assoc.name || 'Sem nome', '', '', ''];

      rowValues.forEach((val, idx) => {
        const colNumber = idx + 1;
        const cell = row.getCell(colNumber);
        cell.value = val;

        if (isZebra) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: COLOR_ZEBRA },
          };
        }

        cell.border = rowBorder;

        if (colNumber === 1) {
          cell.font = { name: 'Calibri', size: 9, color: { argb: COLOR_TEXT_SEQ } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else if (colNumber === 2) {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_TEXT_DARK } };
          cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1, wrapText: true };
        } else if (includeDepartment && colNumber === 3) {
          cell.font = { name: 'Calibri', size: 9, color: { argb: COLOR_TEXT_MUTED } };
          cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1, wrapText: true };
        } else if (colNumber === dateColIndex) {
          cell.font = { name: 'Calibri', size: 9.5, color: { argb: COLOR_TEXT_DARK } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          cell.numFmt = 'dd/mm/yyyy';
        } else if (colNumber === recipientNameColIndex) {
          cell.font = { name: 'Calibri', size: 9.5, color: { argb: COLOR_TEXT_DARK } };
          cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1, wrapText: true };
        } else {
          cell.font = { name: 'Calibri', size: 9.5, color: { argb: COLOR_TEXT_DARK } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        }
      });
    });

    let currentRow = dataStartRow + associates.length;

    // Extra blank rows for manual additions
    if (extraBlankRows > 0) {
      const sepRow = worksheet.getRow(currentRow);
      sepRow.height = 20;
      worksheet.mergeCells(`A${currentRow}:${lastColLetter}${currentRow}`);
      const sepCell = sepRow.getCell(1);
      sepCell.value = 'INCLUSÕES MANUAIS (FUNCIONÁRIOS NÃO LISTADOS ACIMA)';
      sepCell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: COLOR_NAVY } };
      sepCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      for (let c = 1; c <= totalCols; c++) {
        const cell = sepRow.getCell(c);
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: COLOR_SOFT_BLUE },
        };
        cell.border = {
          top: { style: 'thin', color: { argb: COLOR_BLUE } },
          bottom: { style: 'thin', color: { argb: COLOR_BLUE } },
          left: c === 1 ? { style: 'thin', color: { argb: COLOR_BORDER_LIGHT } } : undefined,
          right: c === totalCols ? { style: 'thin', color: { argb: COLOR_BORDER_LIGHT } } : undefined,
        };
      }
      currentRow++;

      for (let i = 0; i < extraBlankRows; i++) {
        const row = worksheet.getRow(currentRow);
        row.height = 25;
        const isZebra = i % 2 === 1;

        for (let c = 1; c <= totalCols; c++) {
          const cell = row.getCell(c);
          cell.value = '';
          cell.border = rowBorder;
          if (isZebra) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: COLOR_ZEBRA },
            };
          }
          if (c === dateColIndex) {
            cell.numFmt = 'dd/mm/yyyy';
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
          } else if (c === recipientNameColIndex) {
            cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
          }
        }
        currentRow++;
      }
    }

    // Closing summary sign-off row
    currentRow++;
    const summaryRow = worksheet.getRow(currentRow);
    summaryRow.height = 26;
    worksheet.mergeCells(`A${currentRow}:${lastColLetter}${currentRow}`);
    const summaryCell = summaryRow.getCell(1);
    summaryCell.value = `RESUMO DA ENTREGA  •  Total Listado: ${associates.length}  |  Brindes Entregues: ________  |  Pendentes: ________  |  Conferido por: ___________________________`;
    summaryCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: COLOR_NAVY } };
    summaryCell.alignment = { horizontal: 'center', vertical: 'middle' };

    for (let c = 1; c <= totalCols; c++) {
      const cell = summaryRow.getCell(c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: COLOR_SOFT_BLUE },
      };
      cell.border = {
        top: { style: 'medium', color: { argb: COLOR_BLUE } },
        bottom: { style: 'medium', color: { argb: COLOR_BLUE } },
        left: c === 1 ? { style: 'thin', color: { argb: COLOR_BLUE } } : undefined,
        right: c === totalCols ? { style: 'thin', color: { argb: COLOR_BLUE } } : undefined,
      };
    }
  }

  private buildSummaryWorksheet(params: {
    workbook: ExcelJS.Workbook;
    tabName: string;
    logoId: number | null;
    sheetTitle: string;
    sheetSubtitle: string;
    groupBy: 'department' | 'initial';
    groups: Array<{ label: string; tabName: string; count: number }>;
    totalEmployees: number;
    nowStr: string;
    scopeLabel: string;
  }) {
    const {
      workbook,
      tabName,
      logoId,
      sheetTitle,
      sheetSubtitle,
      groupBy,
      groups,
      totalEmployees,
      nowStr,
      scopeLabel,
    } = params;

    const COLOR_NAVY = 'FF1B4978';
    const COLOR_BLUE = 'FF2B74B9';
    const COLOR_SOFT_BLUE = 'FFEFF6FF';
    const COLOR_ZEBRA = 'FFF8FAFC';
    const COLOR_BORDER_LIGHT = 'FFCBD5E1';
    const COLOR_BORDER_ROW = 'FF94A3B8';
    const COLOR_TEXT_DARK = 'FF0F172A';
    const COLOR_TEXT_SEQ = 'FF64748B';
    const COLOR_WHITE = 'FFFFFFFF';

    const worksheet = workbook.addWorksheet(tabName, {
      views: [{ state: 'frozen', ySplit: 6, showGridLines: true }],
      pageSetup: {
        paperSize: 9,
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        horizontalCentered: true,
        margins: {
          left: 0.35,
          right: 0.35,
          top: 0.4,
          bottom: 0.55,
          header: 0.2,
          footer: 0.25,
        },
        printTitlesRow: '6:6',
      },
    });

    worksheet.headerFooter.oddFooter = '&LAssociação dos Funcionários — HRSJ&RPágina &P';

    worksheet.columns = [
      { key: 'seq', width: 7 },
      { key: 'group', width: 42 },
      { key: 'count', width: 18 },
      { key: 'delivered', width: 20 },
      { key: 'notes', width: 24 },
    ];

    const groupTypeLabel = groupBy === 'department' ? 'Por Setor' : 'Por Inicial (A–Z)';

    this.createStyledHeaderBlock({
      worksheet,
      totalCols: 5,
      lastColLetter: 'E',
      logoId,
      sheetTitle: `${sheetTitle} — RESUMO GERAL`,
      sheetSubtitle,
      metaLeft: `Emissão: ${nowStr}  •  Total Geral: ${totalEmployees}  •  ${scopeLabel}`,
      metaRight: `Divisão em Abas: ${groupTypeLabel} (${groups.length} abas)`,
    });

    const headerRow = worksheet.getRow(6);
    headerRow.height = 26;
    const headers = [
      'Nº',
      groupBy === 'department' ? 'SETOR / DEPARTAMENTO (ABA)' : 'INICIAL DO NOME (ABA)',
      'QTD. FUNCIONÁRIOS',
      'BRINDES ENTREGUES',
      'OBSERVAÇÕES / CONFERÊNCIA',
    ];

    headers.forEach((text, idx) => {
      const colNumber = idx + 1;
      const cell = headerRow.getCell(colNumber);
      cell.value = text;
      cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: COLOR_WHITE } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NAVY } };
      cell.alignment = {
        horizontal: colNumber === 2 ? 'left' : 'center',
        vertical: 'middle',
        indent: colNumber === 2 ? 1 : 0,
        wrapText: true,
      };
      cell.border = {
        top: { style: 'medium', color: { argb: COLOR_NAVY } },
        bottom: { style: 'medium', color: { argb: COLOR_NAVY } },
        left: { style: 'thin', color: { argb: COLOR_BLUE } },
        right: { style: 'thin', color: { argb: COLOR_BLUE } },
      };
    });

    const rowBorder: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: COLOR_BORDER_LIGHT } },
      bottom: { style: 'thin', color: { argb: COLOR_BORDER_ROW } },
      left: { style: 'thin', color: { argb: COLOR_BORDER_LIGHT } },
      right: { style: 'thin', color: { argb: COLOR_BORDER_LIGHT } },
    };

    const dataStartRow = 7;
    groups.forEach((grp, idx) => {
      const rowNum = dataStartRow + idx;
      const row = worksheet.getRow(rowNum);
      row.height = 22;
      const isZebra = idx % 2 === 1;

      const labelText = groupBy === 'initial' ? `Letra ${grp.label}` : grp.label;
      const values = [idx + 1, labelText, grp.count, '', ''];

      values.forEach((val, cIdx) => {
        const colNumber = cIdx + 1;
        const cell = row.getCell(colNumber);
        cell.value = val;
        cell.border = rowBorder;
        if (isZebra) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_ZEBRA } };
        }
        if (colNumber === 1) {
          cell.font = { name: 'Calibri', size: 9, color: { argb: COLOR_TEXT_SEQ } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else if (colNumber === 2) {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_TEXT_DARK } };
          cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
        } else if (colNumber === 3) {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_NAVY } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else {
          cell.font = { name: 'Calibri', size: 9.5, color: { argb: COLOR_TEXT_DARK } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        }
      });
    });

    // Total Row
    const lastDataRow = dataStartRow + groups.length - 1;
    const totalRowNum = lastDataRow + 1;
    const totalRow = worksheet.getRow(totalRowNum);
    totalRow.height = 26;

    worksheet.mergeCells(`A${totalRowNum}:B${totalRowNum}`);
    const totalLabel = totalRow.getCell(1);
    totalLabel.value = 'TOTAL GERAL';
    totalLabel.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_NAVY } };
    totalLabel.alignment = { horizontal: 'right', vertical: 'middle' };

    const totalCountCell = totalRow.getCell(3);
    totalCountCell.value = { formula: `SUM(C${dataStartRow}:C${lastDataRow})`, result: totalEmployees };
    totalCountCell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: COLOR_NAVY } };
    totalCountCell.alignment = { horizontal: 'center', vertical: 'middle' };

    const totalDeliveredCell = totalRow.getCell(4);
    totalDeliveredCell.value = { formula: `SUM(D${dataStartRow}:D${lastDataRow})`, result: 0 };
    totalDeliveredCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLOR_NAVY } };
    totalDeliveredCell.alignment = { horizontal: 'center', vertical: 'middle' };

    for (let c = 1; c <= 5; c++) {
      const cell = totalRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_SOFT_BLUE } };
      cell.border = {
        top: { style: 'medium', color: { argb: COLOR_BLUE } },
        bottom: { style: 'medium', color: { argb: COLOR_BLUE } },
        left: { style: 'thin', color: { argb: COLOR_BLUE } },
        right: { style: 'thin', color: { argb: COLOR_BLUE } },
      };
    }
  }

  async generateChristmasGiftSpreadsheet(options: {
    scope?: 'active' | 'all' | 'filtered';
    groupBy?: 'none' | 'department' | 'initial';
    title?: string;
    subtitle?: string;
    includeDepartment?: boolean;
    sortBy?: 'name' | 'department';
    extraBlankRows?: number;
    search?: string;
    active?: boolean;
    cardRetrieved?: boolean;
    giftReceived?: boolean;
    maternityLeave?: boolean;
    inssLeave?: boolean;
    department?: string;
    birthDate?: string;
    admissionDate?: string;
    letter?: string;
  }): Promise<Buffer> {
    const scope = options.scope || 'active';
    const groupBy: 'none' | 'department' | 'initial' =
      options.groupBy === 'department' || options.groupBy === 'initial' ? options.groupBy : 'none';
    const includeDepartment = Boolean(options.includeDepartment);
    const sortBy = options.sortBy === 'department' ? 'department' : 'name';
    const extraBlankRows = Math.max(0, Math.min(50, options.extraBlankRows ?? 10));

    const where: any = {
      deletedAt: null,
    };

    if (scope === 'active') {
      where.active = true;
    } else if (scope === 'filtered') {
      if (options.search && options.search.trim()) {
        const searchTerm = options.search.trim();
        const cleanSearch = this.cleanCpf(searchTerm);
        const orConditions: any[] = [
          { name: { startsWith: searchTerm, mode: 'insensitive' } },
          { name: { contains: ` ${searchTerm}`, mode: 'insensitive' } },
          { name: { contains: searchTerm, mode: 'insensitive' } },
          { email: { contains: searchTerm, mode: 'insensitive' } },
          { cardNumber: { contains: searchTerm, mode: 'insensitive' } },
          { observations: { contains: searchTerm, mode: 'insensitive' } },
        ];
        if (cleanSearch) {
          orConditions.push({ cpf: { contains: cleanSearch } });
        } else {
          orConditions.push({ cpf: { contains: searchTerm } });
        }
        where.OR = orConditions;
      }

      if (options.letter && options.letter.trim() && options.letter !== 'all') {
        where.name = { startsWith: options.letter.trim(), mode: 'insensitive' };
      }

      if (typeof options.active === 'boolean') {
        where.active = options.active;
      }

      if (typeof options.cardRetrieved === 'boolean') {
        where.cardRetrieved = options.cardRetrieved;
      }

      if (typeof options.giftReceived === 'boolean') {
        where.giftReceived = options.giftReceived;
      }

      if (typeof options.maternityLeave === 'boolean') {
        where.maternityLeave = options.maternityLeave;
      }

      if (typeof options.inssLeave === 'boolean') {
        where.inssLeave = options.inssLeave;
      }

      if (options.department && options.department.trim() && options.department !== 'all') {
        const targetNorm = normalizeDepartmentName(options.department);
        where.address = { contains: targetNorm, mode: 'insensitive' };
      }

      if (options.birthDate && options.birthDate.trim()) {
        const dateParts = options.birthDate.trim().split('-');
        if (dateParts.length === 3) {
          const year = parseInt(dateParts[0], 10);
          const month = parseInt(dateParts[1], 10) - 1;
          const day = parseInt(dateParts[2], 10);
          const start = new Date(Date.UTC(year, month, day - 1, 12, 0, 0, 0));
          const end = new Date(Date.UTC(year, month, day + 1, 12, 0, 0, 999));
          where.birthDate = { gte: start, lte: end };
        }
      }

      if (options.admissionDate && options.admissionDate.trim()) {
        const dateParts = options.admissionDate.trim().split('-');
        if (dateParts.length === 3) {
          const year = parseInt(dateParts[0], 10);
          const month = parseInt(dateParts[1], 10) - 1;
          const day = parseInt(dateParts[2], 10);
          const start = new Date(Date.UTC(year, month, day - 1, 12, 0, 0, 0));
          const end = new Date(Date.UTC(year, month, day + 1, 12, 0, 0, 999));
          where.admissionDate = { gte: start, lte: end };
        }
      }
    }

    if (scope !== 'filtered' && options.department && options.department.trim() && options.department !== 'all') {
      const targetNorm = normalizeDepartmentName(options.department);
      where.address = { contains: targetNorm, mode: 'insensitive' };
    }

    const rawAssociates = await this.prisma.associate.findMany({
      where,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        address: true,
        active: true,
      },
    });

    const associates = [...rawAssociates];
    if (sortBy === 'department' && groupBy === 'none') {
      associates.sort((a, b) => {
        const deptA = this.extractCleanDepartment(a.address);
        const deptB = this.extractCleanDepartment(b.address);
        const deptCmp = deptA.localeCompare(deptB, 'pt-BR', { sensitivity: 'base' });
        if (deptCmp !== 0) return deptCmp;
        return (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' });
      });
    } else {
      associates.sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }),
      );
    }

    const currentYear = new Date().getFullYear();
    const sheetTitle =
      (options.title && options.title.trim()) || `CONTROLE DE RETIRADA — BRINDE DE NATAL ${currentYear}`;
    const sheetSubtitle =
      (options.subtitle && options.subtitle.trim()) ||
      'Associação dos Funcionários do Hospital Regional de São Jerônimo';

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Central da Associação — HRSJ';
    workbook.created = new Date();
    workbook.modified = new Date();

    // Register hospital logo ONCE in workbook and reuse across all tabs
    const logoPath = this.resolveHospitalLogoPath();
    const logoId = logoPath
      ? workbook.addImage({
          filename: logoPath,
          extension: 'jpeg',
        })
      : null;

    const nowStr = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const scopeLabel =
      scope === 'active'
        ? 'Funcionários ativos'
        : scope === 'all'
        ? 'Todos os cadastrados'
        : 'Lista filtrada';
    const usedTabNames = new Set<string>();

    if (groupBy === 'none' || associates.length === 0) {
      const deptMeta =
        options.department && options.department !== 'all' ? ` • Setor: ${options.department}` : '';
      const tabName = this.sanitizeWorksheetName(`Brinde de Natal ${currentYear}`, usedTabNames);

      this.buildAssociateListWorksheet({
        workbook,
        tabName,
        logoId,
        sheetTitle,
        sheetSubtitle,
        associates,
        includeDepartment,
        extraBlankRows,
        metaLeft: `Emissão: ${nowStr}  •  Total na lista: ${associates.length}  •  ${scopeLabel}${deptMeta}`,
        footerLeft: 'Associação dos Funcionários — HRSJ',
      });
    } else {
      const groupMap = new Map<
        string,
        Array<{ id: string; name: string; address: string | null; active: boolean }>
      >();

      for (const assoc of associates) {
        const key =
          groupBy === 'department'
            ? this.extractCleanDepartment(assoc.address)
            : this.extractInitialLetter(assoc.name);
        if (!groupMap.has(key)) {
          groupMap.set(key, []);
        }
        groupMap.get(key)!.push(assoc);
      }

      const sortedKeys = Array.from(groupMap.keys()).sort((a, b) => {
        if (groupBy === 'initial') {
          if (a === 'Outros') return 1;
          if (b === 'Outros') return -1;
        }
        return a.localeCompare(b, 'pt-BR', { sensitivity: 'base' });
      });

      // Reserve summary tab name first so it comes at the beginning of the workbook
      const summaryTabName = this.sanitizeWorksheetName('Resumo Geral', usedTabNames);
      const preparedGroups = sortedKeys.map((key) => {
        const items = groupMap.get(key)!;
        items.sort((a, b) =>
          (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }),
        );
        const tabName = this.sanitizeWorksheetName(key, usedTabNames);
        return { label: key, tabName, items };
      });

      this.buildSummaryWorksheet({
        workbook,
        tabName: summaryTabName,
        logoId,
        sheetTitle,
        sheetSubtitle,
        groupBy,
        groups: preparedGroups.map((g) => ({
          label: g.label,
          tabName: g.tabName,
          count: g.items.length,
        })),
        totalEmployees: associates.length,
        nowStr,
        scopeLabel,
      });

      for (const grp of preparedGroups) {
        const contextText =
          groupBy === 'department' ? `Setor: ${grp.label}` : `Inicial: Letra ${grp.label}`;
        this.buildAssociateListWorksheet({
          workbook,
          tabName: grp.tabName,
          logoId,
          sheetTitle,
          sheetSubtitle,
          associates: grp.items,
          // When split by department, the sector is already the tab & header; still allow if user explicitly checked it
          includeDepartment: groupBy === 'department' ? false : includeDepartment,
          extraBlankRows,
          metaLeft: `Emissão: ${nowStr}  •  ${contextText}  •  Total nesta aba: ${grp.items.length}`,
          footerLeft: `HRSJ • ${contextText}`,
        });
      }
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }
}
