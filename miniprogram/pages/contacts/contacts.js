const storage = require('../../utils/storage');

const RELATIONS = ['子女', '老伴', '社区', '医生', '好友'];

Page({
  data: {
    fontScale: 'normal',
    step: 'list', // list | edit
    manageMode: false,
    contacts: [],
    relations: RELATIONS,
    editId: '',
    formName: '',
    formRelation: '子女',
    formPhone: ''
  },

  onShow() {
    const app = getApp();
    this.setData({
      fontScale: app.globalData.fontScale,
      contacts: storage.getContacts()
    });
  },

  onBack() {
    if (this.data.step === 'edit') {
      this.setData({ step: 'list' });
      return;
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/tools/tools' }) });
  },

  onToggleManage() {
    this.setData({ manageMode: !this.data.manageMode });
  },

  onStartAdd() {
    this.setData({
      step: 'edit',
      manageMode: false,
      editId: '',
      formName: '',
      formRelation: '子女',
      formPhone: ''
    });
  },

  onEditContact(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.contacts.find((c) => c.id === id);
    if (!target) return;
    this.setData({
      step: 'edit',
      editId: target.id,
      formName: target.name,
      formRelation: target.relation || '家人',
      formPhone: target.phone
    });
  },

  onSelectRelation(e) {
    const rel = e.currentTarget.dataset.rel;
    if (rel) this.setData({ formRelation: rel });
  },

  onInputName(e) { this.setData({ formName: e.detail.value }); },
  onInputPhone(e) { this.setData({ formPhone: e.detail.value }); },

  onSaveContact() {
    const name = this.data.formName.trim();
    const phone = this.data.formPhone.replace(/[^\d\-+]/g, '').trim();
    if (!name) {
      wx.showToast({ title: '请输入称呼或姓名', icon: 'none' });
      return;
    }
    if (phone.length < 3) {
      wx.showToast({ title: '请输入正确的电话号码', icon: 'none' });
      return;
    }
    const contacts = storage.saveContact({
      id: this.data.editId || undefined,
      name,
      relation: this.data.formRelation,
      phone
    });
    this.setData({ contacts, step: 'list', editId: '' });
    wx.showToast({ title: '已保存', icon: 'success' });
  },

  onDeleteContact(e) {
    const id = e.currentTarget.dataset.id;
    const name = e.currentTarget.dataset.name || '该联系人';
    wx.showModal({
      title: '删除亲情卡',
      content: `确定删除“${name}”吗？`,
      confirmText: '删除',
      cancelText: '取消',
      success: (r) => {
        if (!r.confirm) return;
        const contacts = storage.deleteContact(id);
        this.setData({ contacts, manageMode: contacts.length ? this.data.manageMode : false });
      }
    });
  },

  onCallCard(e) {
    if (this.data.manageMode) {
      this.onEditContact(e);
      return;
    }
    const phone = e.currentTarget.dataset.phone;
    const name = e.currentTarget.dataset.name || '';
    if (!phone) return;
    wx.makePhoneCall({
      phoneNumber: phone,
      fail: () => {
        wx.showToast({ title: `未能拨通 ${name}`, icon: 'none' });
      }
    });
  },

  onCallEmergency(e) {
    const phone = e.currentTarget.dataset.phone;
    const label = e.currentTarget.dataset.label;
    wx.showModal({
      title: `拨打 ${label}`,
      content: `即将拨打 ${phone}，确认拨打吗？`,
      confirmText: '确认拨打',
      cancelText: '取消',
      success: (r) => {
        if (r.confirm) wx.makePhoneCall({ phoneNumber: phone });
      }
    });
  }
});
