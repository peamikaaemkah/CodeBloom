const User = require("./User");

class Student extends User {
  constructor(userData, progressList = []) {
    super(userData);
    this.progressList = progressList;
  }
  canAccessModule(chapterNo) {
    if (chapterNo === 1) return true;
    const prev = this.progressList.find((p) => p.module.chapterNo === chapterNo - 1);
    return prev ? prev.isMastered : false;
  }
}
module.exports = Student;