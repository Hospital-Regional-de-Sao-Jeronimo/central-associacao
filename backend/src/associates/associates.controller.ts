import {
  Controller,
  Get,
  Post,
  Body,
  Put,
  Param,
  Delete,
  Query,
  Patch,
  Res,
  Headers,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Response } from 'express';
import { AssociatesService } from './associates.service';
import { CreateAssociateDto } from './dto/create-associate.dto';
import { UpdateAssociateDto } from './dto/update-associate.dto';
import { ToggleGiftDto } from './dto/toggle-gift.dto';

@Controller('associates')
export class AssociatesController {
  constructor(private readonly associatesService: AssociatesService) {}

  @Post()
  create(@Body() createAssociateDto: CreateAssociateDto) {
    return this.associatesService.create(createAssociateDto);
  }

  @Post('import-ldap')
  importAllFromLdap() {
    return this.associatesService.importAllFromLdap();
  }

  @Get('departments')
  getDepartments() {
    return this.associatesService.getDepartments();
  }

  @Get('partner-view')
  findAllForPartner(
    @Query('search') search?: string,
    @Query('active') active?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('partnerBenefitId') partnerBenefitId?: string,
  ) {
    const activeBool = active !== undefined && active !== '' ? active === 'true' : undefined;
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 15;

    return this.associatesService.findAllForPartner(
      search,
      activeBool,
      pageNum,
      limitNum,
      partnerBenefitId,
    );
  }

  @Get('export/pdf')
  async exportPdf(
    @Res() res: Response,
    @Query('search') search?: string,
    @Query('active') active?: string,
    @Query('partner') partner?: string,
  ) {
    const activeBool = active !== undefined && active !== '' ? active === 'true' : undefined;
    const buffer = await this.associatesService.generateAssociatesPdf({
      search,
      active: activeBool,
      partnerName: partner,
    });

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="lista_associados_hrsj.pdf"',
      'Content-Length': buffer.length.toString(),
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    });

    res.end(buffer);
  }

  @Get('export/gift-xlsx')
  async exportGiftSpreadsheet(
    @Res() res: Response,
    @Headers('authorization') authHeader?: string,
    @Query('scope') scope?: 'active' | 'all' | 'filtered',
    @Query('groupBy') groupBy?: 'none' | 'department' | 'initial',
    @Query('title') title?: string,
    @Query('subtitle') subtitle?: string,
    @Query('includeDepartment') includeDepartment?: string,
    @Query('sortBy') sortBy?: 'name' | 'department',
    @Query('extraBlankRows') extraBlankRows?: string,
    @Query('search') search?: string,
    @Query('active') active?: string,
    @Query('cardRetrieved') cardRetrieved?: string,
    @Query('giftReceived') giftReceived?: string,
    @Query('maternityLeave') maternityLeave?: string,
    @Query('inssLeave') inssLeave?: string,
    @Query('department') department?: string,
    @Query('birthDate') birthDate?: string,
    @Query('admissionDate') admissionDate?: string,
    @Query('letter') letter?: string,
  ) {
    if (!authHeader) {
      throw new UnauthorizedException('Autenticação obrigatória para exportar esta planilha.');
    }

    const isAdmin = await this.associatesService.verifyAdminAuthorization(authHeader);
    if (!isAdmin) {
      throw new ForbiddenException('Apenas administradores podem exportar a planilha de controle de brindes.');
    }

    const activeBool = active !== undefined && active !== '' ? active === 'true' : undefined;
    const cardRetrievedBool =
      cardRetrieved !== undefined && cardRetrieved !== '' ? cardRetrieved === 'true' : undefined;
    const giftReceivedBool =
      giftReceived !== undefined && giftReceived !== '' ? giftReceived === 'true' : undefined;
    const maternityLeaveBool =
      maternityLeave !== undefined && maternityLeave !== '' ? maternityLeave === 'true' : undefined;
    const inssLeaveBool =
      inssLeave !== undefined && inssLeave !== '' ? inssLeave === 'true' : undefined;
    const extraRowsNum = extraBlankRows !== undefined && extraBlankRows !== '' ? parseInt(extraBlankRows, 10) : 10;
    const resolvedGroupBy: 'none' | 'department' | 'initial' =
      groupBy === 'department' || groupBy === 'initial' ? groupBy : 'none';

    const buffer = await this.associatesService.generateChristmasGiftSpreadsheet({
      scope: scope || 'active',
      groupBy: resolvedGroupBy,
      title,
      subtitle,
      includeDepartment: includeDepartment === 'true',
      sortBy: sortBy === 'department' ? 'department' : 'name',
      extraBlankRows: Number.isNaN(extraRowsNum) ? 10 : Math.max(0, Math.min(50, extraRowsNum)),
      search,
      active: activeBool,
      cardRetrieved: cardRetrievedBool,
      giftReceived: giftReceivedBool,
      maternityLeave: maternityLeaveBool,
      inssLeave: inssLeaveBool,
      department,
      birthDate,
      admissionDate,
      letter,
    });

    const year = new Date().getFullYear();
    const suffix =
      resolvedGroupBy === 'department'
        ? '_por_setor'
        : resolvedGroupBy === 'initial'
        ? '_por_inicial'
        : '';
    const filename = `controle_brinde_natal_hrsj_${year}${suffix}.xlsx`;

    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length.toString(),
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    });

    res.end(buffer);
  }

  @Get()
  findAll(
    @Query('search') search?: string,
    @Query('active') active?: string,
    @Query('cardRetrieved') cardRetrieved?: string,
    @Query('giftReceived') giftReceived?: string,
    @Query('maternityLeave') maternityLeave?: string,
    @Query('inssLeave') inssLeave?: string,
    @Query('department') department?: string,
    @Query('birthDate') birthDate?: string,
    @Query('admissionDate') admissionDate?: string,
    @Query('letter') letter?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const activeBool = active !== undefined && active !== '' ? active === 'true' : undefined;
    const cardRetrievedBool = cardRetrieved !== undefined && cardRetrieved !== '' ? cardRetrieved === 'true' : undefined;
    const giftReceivedBool = giftReceived !== undefined && giftReceived !== '' ? giftReceived === 'true' : undefined;
    const maternityLeaveBool =
      maternityLeave !== undefined && maternityLeave !== '' ? maternityLeave === 'true' : undefined;
    const inssLeaveBool = inssLeave !== undefined && inssLeave !== '' ? inssLeave === 'true' : undefined;
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 10;

    return this.associatesService.findAll(
      search,
      activeBool,
      cardRetrievedBool,
      giftReceivedBool,
      maternityLeaveBool,
      inssLeaveBool,
      department,
      birthDate,
      admissionDate,
      letter,
      pageNum,
      limitNum,
    );
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.associatesService.findOne(id);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() updateAssociateDto: UpdateAssociateDto) {
    return this.associatesService.update(id, updateAssociateDto);
  }

  @Patch(':id/toggle-card')
  toggleCardRetrieved(
    @Param('id') id: string,
    @Body('cardRetrieved') cardRetrieved?: boolean,
  ) {
    return this.associatesService.toggleCardRetrieved(id, cardRetrieved);
  }

  @Patch(':id/toggle-gift')
  toggleGiftReceived(
    @Param('id') id: string,
    @Body() toggleGiftDto: ToggleGiftDto,
  ) {
    return this.associatesService.toggleGiftReceived(id, toggleGiftDto.giftReceived);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.associatesService.remove(id);
  }
}
